export interface Concept {
  label: string;
  terms: string;
  domains?: readonly string[];
}

// Each row describes a subject through words that can occur in different
// bookmarks about it. Hostnames are exact service identities for local matching.
export const concepts: readonly Concept[] = [
  {
    label: "Front End",
    terms:
      "frontend browser component responsive stylesheet layout grid flexbox viewport markup dom rendering hydration bundler polyfill animation routing javascript react vue angular css bem",
    domains: ["getbem.com", "css-tricks.com", "web.dev", "caniuse.com", "embedresponsively.com"],
  },
  {
    label: "Back End",
    terms:
      "backend server middleware microservice controller routing runtime framework handler worker queue cache concurrency session proxy gateway nodejs express django spring",
  },
  {
    label: "Web accessibility",
    terms:
      "accessibility accessible wcag aria semantic keyboard navigation focus contrast captions screenreader assistive disability impairment landmark alt transcript inclusive compliance audit",
    domains: ["webaim.org"],
  },
  {
    label: "Time tracking",
    terms:
      "timesheet timer time tracker stopwatch pomodoro tracking productivity hours attendance billing timekeeping clock focus breaks invoicing schedule billable",
    domains: ["clockify.me", "toggl.com", "pomofocus.io"],
  },
  {
    label: "Renting",
    terms:
      "apartment landlord rental rent lease agreement registration tenancy tenant deposit property housing eviction sublet sublease roommate leasing realtor",
  },
  {
    label: "Web analytics",
    terms:
      "analytics tracking conversion audience retention visitor attribution metrics traffic campaign segmentation event funnel engagement impression clickstream pageview session cohort bounce",
    domains: ["analytics.google.com", "plausible.io", "matomo.org", "mixpanel.com"],
  },
  {
    label: "Diagramming",
    terms:
      "diagram drawing flowchart whiteboard wireframe mindmap collaborative sketch canvas shapes connector stencil uml swimlane diagramming brainstorming mapping drawn",
    domains: [
      "excalidraw.com",
      "draw.io",
      "diagrams.net",
      "app.diagrams.net",
      "miro.com",
      "lucidchart.com",
    ],
  },
  {
    label: "Virtualization",
    terms:
      "virtualization virtualbox vagrant hypervisor virtual machine vmware guest emulation vm qemu kvm provisioning vdi openstack hyperv virtualisation sandbox",
    domains: ["virtualbox.org", "openstack.org"],
  },
  {
    label: "Code repositories",
    terms:
      "repository repo commit pull branch merge fork clone git workflow bitbucket stash diff checkout revision rebase upstream contributor changelog versioning",
  },
  {
    label: "Cloud storage",
    terms:
      "storage drive backup download files upload folder cloud sharing transfer dropbox onedrive sync archive space quota icloud synchronization",
  },
  {
    label: "Web metadata",
    terms:
      "metadata metatag protocol ogp opengraph graph microdata schema markup jsonld rdf structured tags preview snippet attributes microformats favicon",
  },
  {
    label: "Mobile",
    terms:
      "mobile smartphone tablet android ios iphone ipad flutter kotlin swift xcode gradle emulator simulator apk swiftui jetpack notification native touchscreen",
    domains: ["developer.android.com", "flutter.dev"],
  },
  {
    label: "API",
    terms:
      "api endpoint rest restful request response header payload webhook openapi swagger postman graphql json oauth authentication sdk pagination http grpc websocket",
    domains: ["postman.com", "swagger.io"],
  },
  {
    label: "Databases",
    terms:
      "database sql nosql schema query relational table column join transaction indexing migration replication sharding normalization constraint isolation orm postgres mysql sqlite",
    domains: ["dbdiagram.io", "sqlbolt.com"],
  },
  {
    label: "Data engineering",
    terms:
      "etl ingestion pipeline warehouse orchestration streaming batch processing lakehouse transformation analytics parquet airflow spark hadoop kafka snowflake bigquery dbt flink",
  },
  {
    label: "Data visualization",
    terms:
      "visualization chart graph plot dashboard histogram scatterplot heatmap axis legend interactive infographic analytics plotting tableau matplotlib seaborn plotly chartjs highcharts",
    domains: ["chartjs.org", "d3js.org"],
  },
  {
    label: "DevOps",
    terms:
      "devops deployment infrastructure automation continuous integration delivery monitoring observability logging container orchestration provisioning cluster pipeline docker kubernetes terraform ansible jenkins",
  },
  {
    label: "Developer tools",
    terms:
      "cli command terminal emulator ide editor debugger breakpoint compiler shell formatter linter autocomplete refactoring extension plugin syntax highlighting vscode vim neovim jetbrains intellij eslint",
    domains: ["code.visualstudio.com", "neovim.io", "codelabs.developers.google.com"],
  },
  {
    label: "Testing",
    terms:
      "testing assertion fixture mocking coverage regression unit integration automation browser playwright vitest jest cypress selenium pytest junit snapshot benchmark quality assurance",
    domains: ["playwright.dev", "vitest.dev"],
  },
  {
    label: "Security",
    terms:
      "cybersecurity security privacy xss csrf csp authentication authorization identity encryption password passkey verification phishing malware vulnerability firewall audit patch compliance protection mfa owasp",
    domains: ["owasp.org"],
  },
  {
    label: "UX design",
    terms:
      "ux ui usability prototype wireframe mockup interface interaction onboarding persona journey flows navigation heuristic research feedback testing figma figjam sketch",
  },
  {
    label: "Typography",
    terms:
      "typography font typeface kerning serif sans lettering spacing glyph ligature variable weight italic bold typesetting calligraphy baseline tracking leading monospace fontface",
    domains: ["fonts.google.com", "fonts.adobe.com"],
  },
  {
    label: "Photography",
    terms:
      "photography photographer photo camera shutter aperture lens exposure portrait focal length iso mirrorless dslr lighting composition focus bokeh flash tripod lightroom raw",
    domains: ["flickr.com", "unsplash.com"],
  },
  {
    label: "Illustration",
    terms:
      "illustration illustrator drawing sketch painting brush digital vector raster ink canvas watercolor linework texture shading character concept artwork procreate inkscape krita",
    domains: ["inkscape.org", "krita.org"],
  },
  {
    label: "Video playback",
    terms:
      "playback stream player streaming bitrate codec buffer video audio resolution subtitles embed playlist autoplay compression dash hls media h264",
    domains: ["videojs.com", "flowplayer.com", "flowplayer.org", "jwplayer.com", "plyr.io"],
  },
  {
    label: "Video editing",
    terms:
      "video editing footage timeline clip transition keyframe montage motion color grading subtitle rendering export codec framerate premiere davinci resolve kdenlive",
    domains: ["kdenlive.org", "shotcut.org"],
  },
  {
    label: "Writing",
    terms:
      "writing author manuscript editing proofreading draft grammar punctuation revision storytelling narrative plot dialogue character fiction poetry essay paragraph creative publishing",
  },
  {
    label: "Note taking",
    terms:
      "notes notebook annotation highlight clipping markdown knowledge journal journaling capture outline backlinks zettelkasten memo writing obsidian evernote logseq tags sync",
    domains: ["evernote.com", "logseq.com"],
  },
  {
    label: "Project management",
    terms:
      "project management kanban backlog milestone timeline sprint agile scrum roadmap task deadline assignment planning prioritization gantt standup retrospective trello asana jira issue board",
    domains: ["trello.com", "asana.com"],
  },
  {
    label: "Team chat",
    terms:
      "chat messaging conversation channel thread collaboration meeting conferencing call webinar screen sharing workspace slack discord teams zoom huddle voice messenger",
    domains: ["slack.com", "teams.microsoft.com", "meet.google.com"],
  },
  {
    label: "Email",
    terms:
      "email mail webmail inbox compose draft recipient sender attachment mailbox signature forwarding filter spam newsletter imap smtp gmail outlook unsubscribe",
    domains: ["mail.google.com", "outlook.live.com"],
  },
  {
    label: "Entrepreneurship",
    terms:
      "entrepreneurship startup founder business venture fundraising investment funding accelerator pitch incubator traction growth validation revenue equity valuation bootstrapping seed investor",
    domains: ["ycombinator.com"],
  },
  {
    label: "Sales",
    terms:
      "sales crm prospect lead funnel pipeline conversion outreach demo negotiation closing deal quota forecasting revenue customer acquisition retention b2b prospecting",
  },
  {
    label: "Online stores",
    terms:
      "ecommerce storefront checkout inventory merchant catalog payment fulfillment marketplace dropshipping shipping cart order retail logistics conversion shopify woocommerce magento bigcommerce",
    domains: ["shopify.com", "woocommerce.com"],
  },
  {
    label: "Travel planning",
    terms:
      "travel itinerary flight hotel destination trip vacation tourism sightseeing accommodation booking luggage passport visa airport fare airline railway rental hostel resort",
    domains: ["expedia.com", "tripadvisor.com"],
  },
  {
    label: "Hiking",
    terms:
      "hiking hike trail trekking backpacking mountain summit campsite camping tent elevation wilderness outdoors route terrain trek ranger backpack boots trailhead",
    domains: ["alltrails.com"],
  },
  {
    label: "Movies",
    terms:
      "movie film cinema director actor cast screenplay trailer release premiere screening boxoffice critic rating review genre streaming festival documentary soundtrack",
    domains: ["letterboxd.com", "imdb.com"],
  },
  {
    label: "Music",
    terms:
      "music song artist band album playlist track concert instrument guitar piano melody chords rhythm recording musician lyrics genre spotify soundcloud",
    domains: ["bandcamp.com", "music.apple.com"],
  },
  {
    label: "Podcasts",
    terms:
      "podcast episode host guest interview audio listening show series transcript subscription feed rss microphone recording broadcast radio podcasting audience listener",
    domains: ["podcasts.apple.com", "pocketcasts.com"],
  },
  {
    label: "Gaming",
    terms:
      "gaming game gameplay console multiplayer walkthrough strategy quest character achievement player steam nintendo xbox playstation esports controller puzzle rpg speedrun",
    domains: ["store.steampowered.com", "gog.com"],
  },
  {
    label: "Shopping deals",
    terms:
      "shopping coupon discount price bargain sale clearance cashback voucher deal promo promotion offer comparison savings shipping rebate retailer wishlist outlet",
    domains: ["slickdeals.net", "retailmenot.com"],
  },
  {
    label: "Recipes",
    terms:
      "food recipe cooking ingredient dinner lunch breakfast meal kitchen preparation serving skillet sauce spice seasoning roast pasta soup vegetarian chicken vegetable",
    domains: ["allrecipes.com", "epicurious.com"],
  },
  {
    label: "Baking",
    terms:
      "baking bread dough flour yeast oven sourdough pastry cake cookie dessert frosting kneading proofing crust sugar butter batter muffin loaf",
  },
  {
    label: "Sports",
    terms:
      "sports athlete team league tournament championship score fixture match stadium player coach schedule standings season football soccer basketball baseball tennis cricket",
  },
  {
    label: "Fitness",
    terms:
      "fitness workout exercise training strength cardio running cycling stretching recovery muscle endurance gym lifting repetition treadmill yoga pilates marathon dumbbell",
    domains: ["strava.com"],
  },
  {
    label: "Online courses",
    terms:
      "course lecture syllabus assignment education classroom curriculum student instructor lesson quiz enrollment certificate university exam learning assessment homework study mooc",
    domains: ["coursera.org", "edx.org", "khanacademy.org"],
  },
  {
    label: "Language learning",
    terms:
      "language vocabulary pronunciation fluency grammar translation conversation immersion listening speaking flashcards conjugation verb tense phrase bilingual dictionary practice comprehension dialect",
    domains: ["duolingo.com", "babbel.com"],
  },
  {
    label: "Gardening",
    terms:
      "gardening garden plant seed soil compost vegetable watering pruning flower perennial harvest mulch fertilizer greenhouse indoor growing propagation pest herbs",
  },
  {
    label: "Home improvement",
    terms:
      "renovation remodeling repair diy woodworking carpentry plumbing flooring furniture installation kitchen bathroom painting cabinet insulation drywall lumber tile drill workshop",
  },
];
