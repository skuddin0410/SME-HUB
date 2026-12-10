import "server-only";
import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mail, people, type Person } from "@/lib/apps/mail";
import { siteUrl } from "@/lib/courses-mail";
import { emailImage } from "@/lib/email/render";
import { planForPrice, type PlanKey } from "@/lib/billing";
import { keepLose } from "@/lib/billing-mail-format";

/**
 * Update 60: every payment or plan change emails the member AND the Hub team's billing inbox.
 *
 * | What happens                         | Member              | Hub team                                  |
 * | Upgrade (Free to paid)               | upgrade-receipt     | team-payment-received + team-plan-change |
 * | Upgrade to a higher plan             | upgrade-receipt     | team-payment-received + team-plan-change |
 * | Renewal paid                         | renewal-receipt     | team-payment-received                     |
 * | Course bought                        | (course-receipt)    | team-payment-received                     |
 * | Lower paid plan                      | plan-changed-down   | team-plan-change                          |
 * | Cancelled                            | plan-cancelled      | team-plan-change                          |
 * | Paid plan ended, now Free            | plan-downgraded     | team-plan-change                          |
 * | Renewal payment declined             | payment-failed      | team-payment-failed                       |
 *
 * Each email goes once per Stripe event (mail_sent key "bill:<event id>:<email>"), so a repeated webhook can't send it
 * twice. Emails never make the webhook fail.
 */

type Any = Record<string, unknown> & { [k: string]: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const RANK: Record<PlanKey, number> = { free: 0, plus: 1, advisor: 2 };
const NAME: Record<PlanKey, string> = { free: "Free", plus: "Plus", advisor: "SMB Circle Advisor" };

const money = (cents: number | null | undefined) => `$${((cents ?? 0) / 100).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (unix: number | null | undefined) =>
  unix ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", month: "long", day: "numeric", year: "numeric" }).format(new Date(unix * 1000)) : "";
const today = () => day(Math.floor(Date.now() / 1000));
const id = (v: unknown): string | null => (typeof v === "string" ? v : v && typeof v === "object" && "id" in v ? String((v as { id: string }).id) : null);

/** The Hub team's billing inbox (a server setting; support@smbcircle.com until it is set). */
export const billingTeam = (): Person => ({ id: "billing-team", email: process.env.BILLING_TEAM_EMAIL || "support@smbcircle.com", name: "SMB Circle team", first: "SMB Circle team", headline: "", avatar: null });

/** The member behind a Stripe customer or subscription. */
async function memberFor(db: SupabaseClient, customer: string | null, meta?: Record<string, string> | null): Promise<Person | null> {
  let uid = meta?.user_id && /^[0-9a-f-]{36}$/i.test(meta.user_id) ? meta.user_id : null;
  if (!uid && customer) {
    const { data } = await db.from("billing_customers").select("user_id").eq("stripe_customer_id", customer).maybeSingle();
    uid = (data?.user_id as string | undefined) ?? null;
  }
  if (!uid) return null;
  return (await people([uid])).get(uid) ?? null;
}

/** "Owner, Morgan Home Renovations · Mississauga, ON" for the team emails. */
async function role(db: SupabaseClient, m: Person) {
  const { data } = await db.from("profiles").select("headline, location").eq("id", m.id).maybeSingle();
  return [data?.headline, data?.location].filter(Boolean).join(" · ");
}

function card(pm: unknown): string {
  const c = (pm as { card?: { brand?: string; last4?: string } } | null)?.card;
  return c?.last4 ? `${c.brand ? c.brand[0].toUpperCase() + c.brand.slice(1) : "Card"} ending ${c.last4}` : "Card on file";
}

const stripeUrl = (live: boolean, path: string) => `https://dashboard.stripe.com/${live ? "" : "test/"}${path}`;

/** This month's paid total and paying members, for the team's payment email. */
async function monthSoFar(stripe: Stripe, db: SupabaseClient) {
  let revenue = 0;
  let seen = 0;
  try {
    const start = new Date();
    start.setUTCDate(1);
    start.setUTCHours(0, 0, 0, 0);
    for await (const inv of stripe.invoices.list({ status: "paid", created: { gte: Math.floor(start.getTime() / 1000) }, limit: 100 })) {
      revenue += inv.amount_paid ?? 0;
      if (++seen >= 1000) break; // keeps the webhook quick
    }
  } catch {
    /* the email still goes without it */
  }
  const { count } = await db.from("subscriptions").select("user_id", { count: "exact", head: true }).in("status", ["active", "trialing", "past_due"]);
  return { month_revenue: money(revenue), paying_members: String(count ?? 0) };
}

async function teamCard(db: SupabaseClient, m: Person) {
  const site = siteUrl();
  return {
    member_name: m.name,
    member_email: m.email,
    member_role: await role(db, m),
    member_photo_url: emailImage(site, m.avatar) ?? `${site}/email-assets/logo.png`,
    member_admin_url: `${site}/cms/members/${m.id}`,
  };
}

/** Called by the Stripe webhook for every verified event. */
export async function billingEmails(event: Stripe.Event, stripe: Stripe, db: SupabaseClient): Promise<void> {
  try {
    const key = (tpl: string) => `bill:${event.id}:${tpl}`;
    const site = siteUrl();
    const live = !!event.livemode;
    const o = event.data.object as unknown as Any;

    if (event.type === "invoice.paid") {
      if (!(o.amount_paid > 0)) return;
      const subId = id(o.subscription) ?? id(o.parent?.subscription_details?.subscription);
      if (!subId) return; // a course is paid through Checkout, not an invoice
      const sub = (await stripe.subscriptions.retrieve(subId, { expand: ["default_payment_method"] })) as unknown as Any;
      const price = planForPrice(sub.items?.data?.[0]?.price?.id, process.env);
      if (!price) return;
      const m = await memberFor(db, id(o.customer), sub.metadata);
      if (!m) return;
      const line = o.lines?.data?.[0] as Any | undefined;
      const end = (line?.period?.end as number | undefined) ?? sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end;
      const sub_total = (o.total_excluding_tax as number | undefined) ?? (o.subtotal as number);
      const tax = (o.total as number) - sub_total;
      const taxLabel = tax > 0 ? "GST/HST" : "Tax";
      const period = price.interval === "year" ? "Yearly" : "Monthly";
      const pay = card(sub.default_payment_method);
      const upgrade = o.billing_reason === "subscription_create" || o.billing_reason === "subscription_update";
      const common = { plan_name: NAME[price.plan], card: pay, tax_label: taxLabel, gst_no: process.env.GST_NO ?? "", invoice_url: o.hosted_invoice_url || `${site}/billing`, billing_url: `${site}/billing` };

      if (upgrade) {
        await mail("upgrade-receipt", m, {
          ...common, plan_period: period, plan_price: money(sub_total), tax: money(tax), total: money(o.total), invoice_no: o.number ?? "",
          paid_date: day(o.status_transitions?.paid_at ?? o.created), renew_date: day(end),
          digest_url: `${site}/settings`, group_url: `${site}/groups`, viewers_url: `${site}/profile`,
        }, { once: key("upgrade-receipt") });
      } else {
        await mail("renewal-receipt", m, {
          ...common, month_invoice: o.number ?? "", month_paid: day(o.status_transitions?.paid_at ?? o.created),
          month_period: period, month_price: money(sub_total), month_tax: money(tax), month_total: money(o.total),
          next_charge: day(end),
        }, { once: key("renewal-receipt") });
      }
      const team = billingTeam();
      const who = await teamCard(db, m);
      await mail("team-payment-received", team, {
        ...who, ...(await monthSoFar(stripe, db)), card: pay, invoice_no: o.number ?? "", paid_date: day(o.status_transitions?.paid_at ?? o.created),
        pay_type: upgrade ? "Upgrade" : `${period} renewal`, plan_name: NAME[price.plan], plan_period: period, plan_price: money(sub_total),
        tax: money(tax), tax_label: taxLabel, total: money(o.total), stripe_url: stripeUrl(live, `invoices/${o.id}`),
      }, { once: key("team-payment-received") });
      // a brand-new subscription: the plan change itself (a switch between paid plans is told by subscription.updated)
      if (o.billing_reason === "subscription_create") {
        await mail("team-plan-change", team, {
          ...who, change_word: "upgraded", old_plan: "Free", new_plan: NAME[price.plan], change_date: today(),
          change_reason: "Upgraded in Membership plans", stripe_url: stripeUrl(live, `subscriptions/${subId}`),
        }, { once: key("team-plan-change") });
      }
      return;
    }

    if (event.type === "invoice.payment_failed") {
      const subId = id(o.subscription) ?? id(o.parent?.subscription_details?.subscription);
      if (!subId) return;
      const sub = (await stripe.subscriptions.retrieve(subId, { expand: ["default_payment_method"] })) as unknown as Any;
      const price = planForPrice(sub.items?.data?.[0]?.price?.id, process.env);
      const m = await memberFor(db, id(o.customer), sub.metadata);
      if (!m || !price) return;
      const retry = o.next_payment_attempt ? day(o.next_payment_attempt) : "in a few days";
      const v = { plan_name: NAME[price.plan], card: card(sub.default_payment_method), fail_amount: money(o.amount_due), retry_date: retry };
      await mail("payment-failed", m, { ...v, update_card_url: `${site}/billing` }, { once: key("payment-failed") });
      await mail("team-payment-failed", billingTeam(), { ...v, ...(await teamCard(db, m)), stripe_url: stripeUrl(live, `invoices/${o.id}`) }, { once: key("team-payment-failed") });
      return;
    }

    if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      const price = planForPrice(o.items?.data?.[0]?.price?.id, process.env);
      if (!price) return;
      const m = await memberFor(db, id(o.customer), o.metadata);
      if (!m) return;
      const team = billingTeam();
      const end = (o.items?.data?.[0]?.current_period_end as number | undefined) ?? (o.current_period_end as number | undefined);
      const sUrl = stripeUrl(live, `subscriptions/${o.id}`);
      const reason = (o.cancellation_details?.feedback as string | undefined)?.replace(/_/g, " ") || (o.cancellation_details?.comment as string | undefined) || "";

      if (event.type === "customer.subscription.deleted") {
        await mail("plan-downgraded", m, { plan_name: NAME[price.plan], downgrade_date: today(), resume_url: `${site}/membership-plans` }, { once: key("plan-downgraded") });
        await mail("team-plan-change", team, {
          ...(await teamCard(db, m)), change_word: "moved to Free", old_plan: NAME[price.plan], new_plan: "Free", change_date: today(),
          change_reason: reason || "The paid plan ended", stripe_url: sUrl,
        }, { once: key("team-plan-change") });
        return;
      }

      const prev = ((event.data as { previous_attributes?: Any }).previous_attributes ?? {}) as Any;
      // cancelled: keeps the plan until the end of the paid period
      if (prev.cancel_at_period_end === false && o.cancel_at_period_end === true) {
        await mail("plan-cancelled", m, { plan_name: NAME[price.plan], cancel_end: day(end), resume_url: `${site}/billing` }, { once: key("plan-cancelled") });
        await mail("team-plan-change", team, {
          ...(await teamCard(db, m)), change_word: "cancelled", old_plan: NAME[price.plan], new_plan: "Free", change_date: day(end),
          change_reason: reason || "Cancelled in Billing", stripe_url: sUrl,
        }, { once: key("team-plan-change") });
        return;
      }
      // a switch between paid plans
      const oldPrice = prev.items?.data?.[0]?.price?.id as string | undefined;
      const old = oldPrice ? planForPrice(oldPrice, process.env) : null;
      if (old && old.plan !== price.plan) {
        const down = RANK[price.plan] < RANK[old.plan];
        // a change made mid-period applies when the period ends; one that arrived with a new period applies today
        const newPeriod = prev.current_period_end != null || prev.items?.data?.[0]?.current_period_end != null;
        const takes = newPeriod ? today() : day(end) || today();
        if (down) {
          await mail("plan-changed-down", m, {
            old_plan: NAME[old.plan], new_plan: NAME[price.plan], change_date: takes,
            new_price: `${money(o.items?.data?.[0]?.price?.unit_amount)} a ${price.interval} plus tax`,
            ...keepLose(old.plan, price.plan), resume_url: `${site}/billing`, billing_url: `${site}/billing`,
          }, { once: key("plan-changed-down") });
        }
        await mail("team-plan-change", team, {
          ...(await teamCard(db, m)), change_word: down ? "downgraded" : "upgraded", old_plan: NAME[old.plan], new_plan: NAME[price.plan],
          change_date: down ? takes : today(), change_reason: down ? "Chose a lower plan in Billing" : "Upgraded in Membership plans", stripe_url: sUrl,
        }, { once: key("team-plan-change") });
      }
    }
  } catch (e) {
    console.error("billing emails:", (e as Error).message);
  }
}

/** A course bought through Checkout: the Hub team's payment email (the member's receipt is sent by course-payments). */
export async function teamCoursePayment(event: Stripe.Event, db: SupabaseClient, stripe: Stripe): Promise<void> {
  try {
    const s = event.data.object as unknown as Any;
    const m = await memberFor(db, id(s.customer), s.metadata);
    if (!m) return;
    const { data: c } = await db.from("courses").select("title").eq("id", s.metadata?.course_id ?? "").maybeSingle();
    const price = +s.metadata?.price_cents || 0;
    const tax = +s.metadata?.tax_cents || 0;
    await mail("team-payment-received", billingTeam(), {
      ...(await teamCard(db, m)), ...(await monthSoFar(stripe, db)), card: "Card", invoice_no: id(s.payment_intent) ?? s.id, paid_date: today(), pay_type: "Course",
      plan_name: c?.title ?? "Course", plan_period: "One-time", plan_price: money(price), tax: money(tax), tax_label: s.metadata?.tax_label || "Tax",
      total: money(s.amount_total ?? price + tax), stripe_url: stripeUrl(!!event.livemode, `payments/${id(s.payment_intent) ?? ""}`),
    }, { once: `bill:${event.id}:team-payment-received` });
  } catch (e) {
    console.error("course payment team email:", (e as Error).message);
  }
}
