import { softwareDesignTopics, visualDesignTopic } from "../lib/bookmarks/software-design";
import { TOPIC_LEXICON } from "../shared/bookmarks";
import { topicKey, TopicTextSchema, type Topic } from "../lib/bookmarks/topic-catalog";

// Search aliases are interchangeable labels. The filing lexicon also
// contains *related* words (e.g. Redux under React, express under Node.js).
// Keep these separate. Only the library-supported part is ever suggested.
type Entry = readonly [name: string, parent: string | undefined, ...aliases: string[]];
const entries: readonly Entry[] = [
  ["Software engineering", undefined, "Software development", "Programming"],
  ["Web development", "Software engineering", "Web developer"],
  ["Frontend", "Web development", "Front end", "Front-end"],
  ["React", "Frontend", "ReactJS", "React.js", "react.dev", "JSX"],
  ["Redux", "React", "React Redux", "Redux Toolkit"],
  ["Next.js", "React", "NextJS"],
  ["Angular", "Frontend", "AngularJS", "Angular 2", "Angular2"],
  ["Vue", "Frontend", "Vue.js", "VueJS", "Nuxt.js", "NuxtJS"],
  ["CSS", "Frontend", "CSS3", "Stylesheets", "MaterializeCSS", "Flexbox"],
  ["HTML5", "Frontend", "HTML", "Hypertext markup"],
  ["Bootstrap", "Frontend", "getbootstrap"],
  ["UI components", "Frontend", "UI library", "Component library", "Widgets"],
  ["Web templates", "Frontend", "Website templates", "HTML templates"],
  ["Webpack", "Web development", "webpack.js.org"],
  ["JavaScript", "Web development", "ECMAScript", "ES6"],
  ["TypeScript", "Web development", "TSX"],
  ["MEAN Stack", "Web development", "MEANStack", "MeanJS", "Mean.io"],
  ["MERN Stack", "Web development", "MERN"],
  ["Web standards", "Web development", "w3.org", "whatwg.org"],
  ["Web metadata", "Web development", "Open graph", "Meta tags", "ogp.me"],
  ["Backend", "Web development", "Back end", "Back-end"],
  ["Python", "Software engineering", "python.org", "PyPI"],
  ["Java", "Software engineering", "JVM", "OpenJDK"],
  ["Node.js", "Backend", "NodeJS", "Node JS"],
  ["Express.js", "Node.js", "ExpressJS"],
  ["NestJS", "Node.js", "Nest.js"],
  ["API", "Backend", "APIs", "OpenAPI", "Swagger", "Postman"],
  ["HTTP", "Web development", "HTTP headers", "HTTP status"],
  ["JSON tools", "Developer tools", "JSON", "JSONLint", "JSONFormatter"],
  ["Mobile", "Software engineering", "Mobile apps"],
  ["Android", "Mobile", "Android SDK"],
  ["Software design", "Software engineering", "Refactoring"],
  ...softwareDesignTopics,
  ["Testing", "Software engineering", "Unit tests", "End to end testing", "Playwright", "Vitest"],
  ["Security", "Software engineering", "Cybersecurity", "OWASP", "Web security", "OpenSSH", "SSH"],
  ["SSL", "Security", "TLS", "HTTPS certificates"],
  ["Developer tools", "Software engineering", "Dev tools", "DevTools"],
  ["Version control", "Developer tools", "Source control", "VCS"],
  ["Git", "Version control", "Git SCM"],
  ["GitHub", "Git", "GitHub.com"],
  ["GitLab", "Git", "GitLab.com"],
  ["Bitbucket", "Version control", "Bitbucket.org"],
  ["Code editors", "Developer tools", "Text editors", "IDE"],
  ["HTML editors", "Code editors", "HTML editor", "HTML previewer"],
  ["Atom editor", "Code editors", "atom.io"],
  ["JSFiddle", "Code editors", "jsfiddle.net"],
  ["VS Code", "Code editors", "Visual Studio Code", "VSCode"],
  ["Package management", "Developer tools", "npm", "npmjs", "yarnpkg", "pnpm"],
  ["Infrastructure", undefined, "Cloud infrastructure", "Infra"],
  ["DevOps", "Infrastructure", "CI CD", "Deployment", "Continuous integration"],
  [
    "Cloud hosting",
    "Infrastructure",
    "Cloud services",
    "web hosting",
    "herokuapp.com",
    "amazonaws.com",
    "netlify.app",
    "vercel.app",
    "firebaseapp.com",
  ],
  ["Staging sites", "DevOps", "Staging", "Preprod", "Preproduction"],
  ["Linux", "Infrastructure", "Ubuntu", "Debian", "AskUbuntu"],
  ["Virtualization", "Infrastructure", "VirtualBox", "VMware"],
  ["Vagrant", "Virtualization", "Vagrantup"],
  ["Data and search", undefined, "Data engineering"],
  ["Databases", "Data and search", "Database", "SQL", "NoSQL", "RDBMS"],
  ["Database tools", "Databases", "Sequelize", "MongooseJS", "Prisma ORM"],
  ["MongoDB", "Databases", "Mongoose", "Mongo"],
  ["PostgreSQL", "Databases", "Postgres"],
  ["Elasticsearch", "Data and search", "Elastic search", "Elastic stack", "Kibana"],
  ["Data analysis", "Data and search", "Data analytics"],
  ["Data Science", "Data analysis", "NumPy", "Pandas", "Jupyter", "Data mining", "Datasets"],
  [
    "Data visualization",
    "Data analysis",
    "Data visualisation",
    "Chart.js",
    "D3.js",
    "Highcharts",
    "Tableau",
  ],
  ["Machine Learning", "Data and search", "scikit-learn", "XGBoost"],
  ["LLMs", "Machine Learning", "LLM", "Large language models", "Large language model"],
  visualDesignTopic,
  ["Interface design", "Design", "UI design", "UX", "User interface", "User experience"],
  ["Figma", "Interface design", "Figma.com"],
  ["Adobe XD", "Interface design", "xd.adobe.com"],
  ["Diagramming", "Design", "Diagrams", "Flowcharts", "Draw.io"],
  ["Icons", "Design", "Icon", "FontAwesome", "Iconography", "SVG"],
  ["Photography", "Design", "Photos", "Photographers", "Unsplash"],
  ["Inspiration", "Design", "Mood boards", "Dribbble", "Behance"],
  ["Pinterest", "Inspiration", "Pinterest.com"],
  ["Workspaces", undefined, "Productivity"],
  ["Project management", "Workspaces", "Kanban", "Asana", "Basecamp", "ClickUp"],
  ["Trello", "Project management", "Trello.com"],
  ["Issue tracking", "Project management", "Bug tracker", "Jira", "Issue tracker"],
  ["Time tracking", "Workspaces", "Timesheets", "Timesheet", "Time tracker"],
  [
    "Company tools",
    "Workspaces",
    "Work from home",
    "Employee portal",
    "Employee self service",
    "Remote work",
  ],
  ["Time off", "Workspaces", "Leave management", "TimeOff", "Days off"],
  ["Team chat", "Workspaces", "Slack", "Discord", "Microsoft Teams", "Hangouts", "Team messaging"],
  ["Email", "Workspaces", "Mail", "Webmail", "Gmail", "Outlook", "mail.google.com"],
  ["Cloud storage", "Workspaces", "Dropbox", "OneDrive"],
  ["Google Drive", "Cloud storage", "drive.google.com"],
  ["Documents", "Workspaces", "Google Docs", "Document editor"],
  ["Spreadsheets", "Documents", "Spreadsheet", "Google Sheets", "Excel"],
  ["Presentations", "Documents", "Presentation", "Google Slides", "PowerPoint"],
  ["Product feedback", "Workspaces", "User feedback", "Hotjar"],
  [
    "Client work",
    "Workspaces",
    "Clients",
    "Customer portal",
    "Client portal",
    "Client portals",
    "Customers",
  ],
  ["Learning", undefined, "Education", "Courses"],
  ["Tutorials", "Learning", "Tutorial", "How to", "Coursera", "Udemy", "Pluralsight", "edX"],
  [
    "Documentation",
    "Learning",
    "Reference guide",
    "Developer documentation",
    "MDN",
    "developer.mozilla.org",
    "DevDocs",
  ],
  ["Troubleshooting", "Learning", "Technical issues", "Troubleshoot", "Problem solving"],
  [
    "Technical questions",
    "Learning",
    "Stack Exchange",
    "StackExchange",
    "ServerFault",
    "SuperUser",
  ],
  ["Stack Overflow", "Technical questions", "StackOverflow", "Stackoverflow.com"],
  ["Language tools", "Learning", "Grammarly", "Dictionary", "Translation", "DeepL", "Thesaurus"],
  ["Media and marketing", undefined, "Digital media"],
  ["Social media", "Media and marketing", "Social network", "Social networking", "Instagram"],
  ["Facebook", "Social media", "Facebook.com"],
  ["Twitter", "Social media", "twitter.com", "x.com"],
  ["LinkedIn", "Social media", "LinkedIn.com"],
  ["Video", "Media and marketing", "Streaming video", "Vimeo", "Videos"],
  ["Video playback", "Video", "Video player", "Video.js", "VideoJS", "Flowplayer"],
  ["YouTube", "Video", "youtu.be"],
  ["Marketing", "Media and marketing", "Advertising", "Digital marketing"],
  ["Email marketing", "Marketing", "Mailchimp", "Campaign monitor", "customer.io"],
  ["Web analytics", "Marketing", "Google Analytics", "analytics.google.com"],
  ["Publishing", "Media and marketing", "WordPress", "Blogs", "Blogging"],
  ["Medium", "Publishing", "Medium.com"],
  ["DEV Community", "Publishing", "dev.to"],
  ["News", "Media and marketing", "Google News", "news.google.com"],
  ["Flipboard", "News", "Flipboard.com"],
  ["Personal", undefined, "Personal life"],
  [
    "Online stores",
    "Personal",
    "Shopping",
    "Online store",
    "Shopify",
    "Ecommerce",
    "WooCommerce",
    "Kirana store",
  ],
  ["Travel planning", "Personal", "Travel", "Flights", "Hotels", "Itinerary"],
  ["Recipes", "Personal", "Cooking", "Recipe"],
  ["Renting", "Personal", "Rentals", "Rental"],
  ["Insurance", "Personal", "Health insurance"],
  ["Entertainment", "Personal", "Netflix", "Movies", "Spotify"],
  ["Finance", "Personal", "Finances"],
  ["Profiles", "Personal", "Profile page", "My profile"],
];

// Fill in unambiguous topics from the shared classifier. Single words like
// "Go" or "Swift" should not create a new topic across a whole library.
const skip = new Set([
  "Go",
  "Swift",
  "Rust",
  "Notion",
  "Obsidian",
  "Flask",
  "Ruby on Rails",
  ".NET",
]);
const parents = new Map([
  ["Front End", "Frontend"],
  ["Back End", "Backend"],
]);
function vocabulary() {
  const terms = new Map<string, Topic>();
  for (const [name, parent, ...aliases] of entries) {
    if (terms.has(name)) throw new Error("Duplicate vocabulary entry");
    terms.set(name, { name, aliases, ...(parent ? { parent } : {}) });
  }
  for (const { topic, parents: chain } of TOPIC_LEXICON) {
    if (terms.has(topic) || skip.has(topic) || !TopicTextSchema.safeParse(topic).success) continue;
    const head = chain?.[0];
    const parent = head ? (parents.get(head) ?? head) : undefined;
    terms.set(topic, { name: topic, aliases: [], ...(parent ? { parent } : {}) });
  }
  const labels = new Set<string>();
  for (const topic of terms.values()) {
    if (topic.parent && !terms.has(topic.parent))
      throw new Error("Unknown vocabulary parent: " + topic.parent);
    for (const label of [topic.name, ...topic.aliases]) {
      const key = topicKey(label);
      if (labels.has(key) || !TopicTextSchema.safeParse(label).success)
        throw new Error("Invalid vocabulary label: " + label);
      labels.add(key);
    }
  }
  return [...terms.values()];
}
export const vocabularyTopics: readonly Topic[] = vocabulary();
