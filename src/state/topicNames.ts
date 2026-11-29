/** The name as saved: no surrounding or repeated spaces. */
export const cleanTopicName = (name: string) => name.trim().replace(/\s+/g, " ");

/** Two names with the same key are duplicates. */
export const topicKey = (name: string) => cleanTopicName(name).toLowerCase();
