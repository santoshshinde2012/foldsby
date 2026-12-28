// One canonical home per classifier label keeps both review modes
// consistent without deriving names from personal folder or page text.
const families = new Map<string, string>();
for (const [name, topics] of Object.entries({
  "Web engineering": [
    "JavaScript",
    "TypeScript",
    "React",
    "Angular",
    "Vue",
    "Next.js",
    "Front End",
    "UI components",
    "Web templates",
    "Web development",
    "Web standards",
    "JavaScript tools",
    "Bootstrap",
    "CSS",
    "HTML",
  ],
  "Backend engineering": [
    "API",
    "HTTP",
    "JSON tools",
    "Node.js",
    "Kafka",
    "Database tools",
    "Databases",
    "Security",
    "Web security",
    "MEAN Stack",
    "MERN Stack",
  ],
  "Developer resources": [
    "Code repositories",
    "Git",
    "Technical Q&A",
    "Developer tools",
    "Developer documentation",
    "Web metadata",
    "Testing",
  ],
  "Visual arts": [
    "Design",
    "Icons",
    "Photography",
    "Diagramming",
    "Illustration",
    "Graphic design",
  ],
  "Team productivity": [
    "Project management",
    "Time tracking",
    "Team chat",
    "Issue tracking",
    "Product feedback",
    "Time off",
    "Cloud storage",
  ],
  "Home & leisure": [
    "Renting",
    "Online stores",
    "Shopping",
    "Recipes",
    "Travel",
    "Travel planning",
  ],
  "Data analysis": ["Data Science", "Data visualization", "Machine learning", "Statistics"],
  "Media library": ["Music", "Video", "Video playback", "Entertainment"],
  "Cloud infrastructure": ["Docker", "Linux", "Kubernetes", "Virtualization", "Cloud hosting"],
})) {
  for (const topic of topics) {
    if (families.has(topic)) throw new Error("Duplicate smart collection topic");
    families.set(topic, name);
  }
}

const names = new Set(families.values());
export function isCollectionName(name: string) {
  return names.has(name);
}
export function collectionForTopic(topic: string) {
  return families.get(topic);
}
