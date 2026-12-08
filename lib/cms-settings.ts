/** The CMS Settings index: every team screen, grouped as in the hub's team menu. `key` is its hub_settings row, if any. */
export const CMS_SETTINGS: { title: string; items: { slug: string; title: string; text: string; key?: string }[] }[] = [
  {
    title: "Hub settings",
    items: [
      { slug: "profiles", key: "profiles", title: "Profiles and directory", text: "What a profile holds, how the directory looks and who can reach whom." },
      { slug: "feed", key: "feed", title: "Feed", text: "What members see in the feed, how they post and how comments behave." },
      { slug: "groups", key: "groups", title: "Groups", text: "Who can start groups, how people join and how groups look." },
      { slug: "blogs", key: "blogs", title: "Member blogs", text: "Who can write, what every post must include, and the approval queue." },
      { slug: "hashtags", key: "hashtags", title: "Hashtags", text: "Where hashtags work, who can start new ones and blocked words." },
      { slug: "stories", key: "stories", title: "Stories", text: "Who can post Community Stories, how long they stay and allowed files." },
      { slug: "help", key: "help", title: "Help Centre", text: "Popular searches and the most asked questions on Help home." },
      { slug: "mobile", key: "mobile", title: "Mobile app", text: "The app's tabs, More menu, pages and in-app purchases." },
      { slug: "automations", key: "automations", title: "Automations", text: "Automatic emails and nudges SMB Circle sends." },
    ],
  },
  {
    title: "Community",
    items: [
      { slug: "content-safety", title: "Content safety", text: "Swearing, sexual remarks and abuse stopped automatically: strikes, suspensions and the word lists." },
      { slug: "moderation", title: "Moderation", text: "Reported content, stories, flagged members, held items, sign-ups, links and safety settings." },
      { slug: "profile-follow-up", title: "Profile follow-up", text: "Members whose profiles need a nudge, with export." },
      { slug: "member-of-the-day", title: "Entrepreneur of the Day", text: "Who is featured on Home each day." },
      { slug: "business-of-the-day", title: "Business of the Day", text: "Which business is featured on Home each day." },
      { slug: "get-unstuck", key: "unstuck", title: "Get unstuck", text: "The forum, owner calls between members, questions waiting for an answer, and free calls a month." },
      { slug: "advisors", title: "Advisor profiles", text: "SMB Advisors, their intro call times and bookings." },
      { slug: "contact", title: "Contact messages", text: "Messages from the Contact us page." },
      { slug: "speed", title: "Speed", text: "How fast each Hub page opens for members, from their own browsers." },
    ],
  },
  {
    title: "Business and AI",
    items: [
      { slug: "businesses", title: "Business directory", text: "Business pages waiting for approval, claims, reviews, categories and directory settings." },
      { slug: "maple", title: "Maple answer library", text: "Approved answers, repeated questions and token use." },
      { slug: "maple-manager", key: "manager", title: "Maple hub manager", text: "What Maple suggests to members, how often, tips by role, and whether it helps." },
    ],
  },
];
