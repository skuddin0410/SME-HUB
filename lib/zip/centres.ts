// Resource-centre and province-guide wording from the design guide. Real organisations and key points
// come from lib/smehub; these are the guide's own headings, lead lines and sample sections.
export const RES: Record<string, { title: string; lead: string; feat: [string, string][] }> = {
  indigenous: { title: "Indigenous Entrepreneurs Resource Centre", lead: "A one-stop hub for building and growing Indigenous businesses in Canada, powered by CanadianSME Small Business Magazine.", feat: [["Holistic support", "Resources for starting a business and for keeping it running and growing."], ["Expert guides", "Startup guides written for Indigenous entrepreneurs."], ["Events calendar", "Upcoming events and partnerships that support Indigenous businesses."], ["Business advisors", "Experienced small business advisors you can talk to."]] },
  women: { title: "Women Entrepreneurs Resource Centre", lead: "A platform committed to uplifting and expanding the presence of women-owned businesses across Canada, supported by CanadianSME Small Business Magazine.", feat: [["Education and skill development", "Educational materials, training programs and workshops on a wide range of business topics."], ["Networking opportunities", "Events where women entrepreneurs connect, exchange ideas and build partnerships."], ["Funding assistance", "Guidance on grants, loans and other funding designed for women entrepreneurs."], ["Mentorship programs", "New entrepreneurs paired with seasoned business professionals."], ["Visibility and advocacy", "A platform to gain recognition and share your story through the magazine."]] },
  black: { title: "Black Entrepreneurs Resource Centre", lead: "A platform dedicated to empowering and growing Black-owned businesses across Canada, powered by CanadianSME Small Business Magazine.", feat: [["Comprehensive education", "Educational materials, training and development programs for managing and growing a business."], ["Networking and collaboration", "Ways to meet other owners and build partnerships."], ["Funding guidance", "Help finding grants, loans and investors."], ["Mentorship", "Advice and support from experienced business owners."], ["Platform for visibility", "A place to showcase your business and your story."]] },
  immigrant: { title: "Immigrant Entrepreneurs Resource Centre", lead: "A platform committed to helping businesses owned by immigrants in Canada grow, supported by CanadianSME Small Business Magazine.", feat: [["Tailored education", "Educational materials and training designed for immigrant entrepreneurs."], ["Networking", "Ways to meet other owners and build a local network."], ["Funding guidance", "Help finding grants, loans and other funding."], ["Mentorship", "Guidance from people who have built businesses in Canada."], ["Business visibility", "A place to promote your business."], ["Language and cultural support", "Help with the language and business culture of a new country."]] },
  lgbtq: { title: "LGBTQ+ Entrepreneurs Resource Centre", lead: "A platform created to support and amplify the growth of LGBTQ+-owned businesses across Canada, powered by CanadianSME Small Business Magazine.", feat: [["Inclusive education", "Workshops, webinars and courses tailored to LGBTQ+ entrepreneurs."], ["Networking and collaboration", "Events and groups for meeting other owners."], ["Funding guidance", "Help finding grants, loans and investors."], ["Mentorship", "Support from experienced LGBTQ+ business owners and allies."]] },
};

/**
 * Update 12: the province guides (the hand-off's GPROVS): slug, name and the short description under each guide's title.
 * Kept apart from the business province list (lib/forsale-shared PROVS: code, name), which the directory and Businesses for Sale use.
 */
export const GPROVS: [string, string, string][] = [
  ["alberta", "Alberta", "A commercially active province with strong resources, market access and government support."],
  ["british-columbia", "British Columbia", "A strong entrepreneurial ecosystem with good market access and support."],
  ["manitoba", "Manitoba", "A diverse central-province economy for establishing, operating and expanding a business."],
  ["new-brunswick", "New Brunswick", "Local economic conditions, market access and government support for every stage of a business."],
  ["newfoundland-and-labrador", "Newfoundland and Labrador", "A resource-based coastal economy with a long fisheries history and varied sectors."],
  ["northwest-territories", "Northwest Territories", "Abundant resources, business opportunities and entrepreneurial incubators."],
  ["nova-scotia", "Nova Scotia", "Opportunities in technology, ocean industries, agriculture, fisheries, tourism and sustainable energy."],
  ["nunavut", "Nunavut", "Resources and insights for establishing, managing and growing an enterprise in the territory."],
  ["ontario", "Ontario", "Tools and information for starting, running and growing an Ontario business, organised by stage."],
  ["prince-edward-island", "Prince Edward Island", "Startup, management and scaling resources, including help with regulation and working capital."],
  ["quebec", "Quebec", "The key steps for establishing, operating and expanding a small business in Quebec."],
  ["saskatchewan", "Saskatchewan", "Resources and advice for starting, operating and scaling a company in the province."],
  ["yukon", "Yukon", "Tools and insights for setting up, running and expanding a small business in the territory."],
];

export const ABBR: Record<string, string> = { alberta: "AB", "british-columbia": "BC", manitoba: "MB", "new-brunswick": "NB", "newfoundland-and-labrador": "NL", "nova-scotia": "NS", "northwest-territories": "NT", nunavut: "NU", ontario: "ON", "prince-edward-island": "PE", quebec: "QC", saskatchewan: "SK", yukon: "YT" };

export const checklist = (n: string): [string, string][] => [
  ["1. Choose your business structure", "Decide between a sole proprietorship, a partnership, a corporation or a co-operative. The choice affects your taxes, your liability and how you raise money."],
  ["2. Register your business", `Register your business name or incorporate with the registry for ${n}, or federally through Corporations Canada.`],
  ["3. Set up your tax accounts", "Get a business number from the Canada Revenue Agency and open the accounts you need, such as GST/HST and payroll."],
  ["4. Check licences and permits", "Find the municipal, provincial or territorial, and federal licences your business needs. The BizPaL service lists them by location and industry."],
  ["5. Look for funding", "Use the AI Grant Finder to see grants and loans that fit your business, and ask in the Funding & Grants group."],
  ["6. Find advisors and peers", `Connect with SMB Circle Advisors and with other owners in ${n} through the People page.`],
];
