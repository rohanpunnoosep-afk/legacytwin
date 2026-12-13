/** Appends one AgentLogEntry for the agent set it was created for. */
export type Log = (agent: string, message: string, usedLLM?: boolean) => void;
