import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  aiConfigs,
  type AiConfig,
  type InsertAiConfig,
  type InsertMessage,
  type InsertSession,
  type InsertUser,
  type InsertWorkspaceSettings,
  type Message,
  messages,
  type Session,
  sessions,
  type User,
  users,
  type WorkspaceSettings,
  workspaceSettings,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;
export const DEFAULT_CONTEXT_ROUNDS = 5;
const DEV_DATA_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  ".dev-data.json"
);
let memoryStoreLoaded = false;

const memoryStore = {
  users: [] as User[],
  aiConfigs: [] as AiConfig[],
  workspaceSettings: [] as WorkspaceSettings[],
  sessions: [] as Session[],
  messages: [] as Message[],
  nextUserId: 1,
  nextAiConfigId: 1,
  nextSessionId: 1,
  nextMessageId: 1,
};

const DEV_AI_PRESETS = [
  {
    name: "DeepSeek",
    provider: "deepseek",
    model: "mock-deepseek",
    avatar: null,
    color: "#10B981",
  },
  {
    name: "Claude",
    provider: "claude",
    model: "mock-claude",
    avatar: null,
    color: "#F97316",
  },
  {
    name: "Gemini",
    provider: "gemini",
    model: "mock-gemini",
    avatar: null,
    color: "#8B5CF6",
  },
] as const;

function isMemoryMode() {
  return process.env.NODE_ENV !== "production" && !process.env.DATABASE_URL;
}

function getNextId(items: Array<{ id: number }>, fallback: number) {
  return items.length > 0
    ? Math.max(...items.map(item => item.id)) + 1
    : fallback;
}

function ensureMemoryStoreLoaded() {
  if (!isMemoryMode() || memoryStoreLoaded) {
    return;
  }

  memoryStoreLoaded = true;

  if (!existsSync(DEV_DATA_FILE)) {
    return;
  }

  try {
    const raw = JSON.parse(readFileSync(DEV_DATA_FILE, "utf-8")) as Record<
      string,
      unknown
    >;

    const usersFromDisk = Array.isArray(raw.users) ? raw.users : [];
    memoryStore.users = usersFromDisk.map(user => {
      const current = user as User;
      return {
        ...current,
        createdAt: new Date(current.createdAt),
        updatedAt: new Date(current.updatedAt),
        lastSignedIn: new Date(current.lastSignedIn),
      };
    });

    const aiConfigsFromDisk = Array.isArray(raw.aiConfigs) ? raw.aiConfigs : [];
    memoryStore.aiConfigs = aiConfigsFromDisk.map(config => {
      const current = config as AiConfig;
      return {
        ...current,
        createdAt: new Date(current.createdAt),
        updatedAt: new Date(current.updatedAt),
      };
    });

    const workspaceSettingsFromDisk = Array.isArray(raw.workspaceSettings)
      ? raw.workspaceSettings
      : [];
    memoryStore.workspaceSettings = workspaceSettingsFromDisk.map(setting => {
      const current = setting as WorkspaceSettings;
      return {
        ...current,
        createdAt: new Date(current.createdAt),
        updatedAt: new Date(current.updatedAt),
      };
    });

    const sessionsFromDisk = Array.isArray(raw.sessions) ? raw.sessions : [];
    memoryStore.sessions = sessionsFromDisk.map(session => {
      const current = session as Session;
      return {
        ...current,
        createdAt: new Date(current.createdAt),
        updatedAt: new Date(current.updatedAt),
      };
    });

    const messagesFromDisk = Array.isArray(raw.messages) ? raw.messages : [];
    memoryStore.messages = messagesFromDisk.map(message => {
      const current = message as Message;
      return {
        ...current,
        createdAt: new Date(current.createdAt),
      };
    });

    memoryStore.nextUserId =
      typeof raw.nextUserId === "number"
        ? raw.nextUserId
        : getNextId(memoryStore.users, 1);
    memoryStore.nextAiConfigId =
      typeof raw.nextAiConfigId === "number"
        ? raw.nextAiConfigId
        : getNextId(memoryStore.aiConfigs, 1);
    memoryStore.nextSessionId =
      typeof raw.nextSessionId === "number"
        ? raw.nextSessionId
        : getNextId(memoryStore.sessions, 1);
    memoryStore.nextMessageId =
      typeof raw.nextMessageId === "number"
        ? raw.nextMessageId
        : getNextId(memoryStore.messages, 1);
  } catch (error) {
    console.warn("[Database] Failed to read dev data file:", error);
  }
}

function persistMemoryStore() {
  if (!isMemoryMode()) {
    return;
  }

  try {
    writeFileSync(DEV_DATA_FILE, JSON.stringify(memoryStore, null, 2), "utf-8");
  } catch (error) {
    console.warn("[Database] Failed to persist dev data file:", error);
  }
}

function pickDefined<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined)
  ) as Partial<T>;
}

function sortByCreatedAtAsc<T extends { createdAt: Date }>(items: T[]) {
  return [...items].sort(
    (left, right) => left.createdAt.getTime() - right.createdAt.getTime()
  );
}

function sortByUpdatedAtDesc<T extends { updatedAt: Date }>(items: T[]) {
  return [...items].sort(
    (left, right) => right.updatedAt.getTime() - left.updatedAt.getTime()
  );
}

function seedDevAiConfigs(userId: number) {
  if (
    !isMemoryMode() ||
    memoryStore.aiConfigs.some(config => config.userId === userId)
  ) {
    return;
  }

  for (let index = 0; index < DEV_AI_PRESETS.length; index += 1) {
    const preset = DEV_AI_PRESETS[index];
    const timestamp = new Date();
    memoryStore.aiConfigs.push({
      id: memoryStore.nextAiConfigId++,
      userId,
      name: preset.name,
      provider: preset.provider,
      model: preset.model,
      apiKey: "",
      apiBase: null,
      systemPrompt: null,
      avatar: preset.avatar,
      color: preset.color,
      enabled: true,
      sortOrder: index,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  }

  persistMemoryStore();
}

function createDefaultWorkspaceSettings(userId: number): WorkspaceSettings {
  const timestamp = new Date();
  return {
    userId,
    contextRounds: DEFAULT_CONTEXT_ROUNDS,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function ensureMemoryWorkspaceSettings(userId: number) {
  let settings = memoryStore.workspaceSettings.find(item => item.userId === userId);
  if (!settings) {
    settings = createDefaultWorkspaceSettings(userId);
    memoryStore.workspaceSettings.push(settings);
    persistMemoryStore();
  }
  return settings;
}

export async function getDb() {
  ensureMemoryStoreLoaded();
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ==================== Users ====================

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) return;

    const existingUser = memoryStore.users.find(
      currentUser => currentUser.openId === user.openId
    );
    const now = new Date();
    if (existingUser) {
      existingUser.name = user.name ?? existingUser.name ?? null;
      existingUser.email = user.email ?? existingUser.email ?? null;
      existingUser.loginMethod =
        user.loginMethod ?? existingUser.loginMethod ?? null;
      existingUser.role =
        user.role ?? (user.openId === ENV.ownerOpenId ? "admin" : existingUser.role);
      existingUser.lastSignedIn = user.lastSignedIn ?? now;
      existingUser.updatedAt = now;
      persistMemoryStore();
      return;
    }

    memoryStore.users.push({
      id: memoryStore.nextUserId++,
      openId: user.openId,
      name: user.name ?? null,
      email: user.email ?? null,
      loginMethod: user.loginMethod ?? null,
      role: user.role ?? (user.openId === ENV.ownerOpenId ? "admin" : "user"),
      createdAt: now,
      updatedAt: now,
      lastSignedIn: user.lastSignedIn ?? now,
    });
    persistMemoryStore();
    return;
  }

  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};

  const textFields = ["name", "email", "loginMethod"] as const;
  for (const field of textFields) {
    const value = user[field];
    if (value === undefined) continue;
    const normalized = value ?? null;
    values[field] = normalized;
    updateSet[field] = normalized;
  }

  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    updateSet.role = "admin";
  }

  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();

  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) return undefined;
    return memoryStore.users.find(user => user.openId === openId);
  }
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

// ==================== Workspace Settings ====================

export async function getWorkspaceSettingsByUserId(userId: number) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) {
      return createDefaultWorkspaceSettings(userId);
    }
    return ensureMemoryWorkspaceSettings(userId);
  }

  const result = await db
    .select()
    .from(workspaceSettings)
    .where(eq(workspaceSettings.userId, userId))
    .limit(1);

  return result[0] ?? createDefaultWorkspaceSettings(userId);
}

export async function upsertWorkspaceSettings(
  userId: number,
  data: Partial<InsertWorkspaceSettings>
) {
  const db = await getDb();
  const contextRounds =
    typeof data.contextRounds === "number" && Number.isInteger(data.contextRounds)
      ? data.contextRounds
      : DEFAULT_CONTEXT_ROUNDS;

  if (!db) {
    if (!isMemoryMode()) {
      return {
        ...createDefaultWorkspaceSettings(userId),
        contextRounds,
      };
    }

    const settings = ensureMemoryWorkspaceSettings(userId);
    settings.contextRounds = contextRounds;
    settings.updatedAt = new Date();
    persistMemoryStore();
    return settings;
  }

  await db
    .insert(workspaceSettings)
    .values({
      userId,
      contextRounds,
    })
    .onDuplicateKeyUpdate({
      set: {
        contextRounds,
      },
    });

  return getWorkspaceSettingsByUserId(userId);
}

// ==================== AI Configs ====================

export async function getAiConfigsByUserId(userId: number) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) return [];
    seedDevAiConfigs(userId);
    return [...memoryStore.aiConfigs]
      .filter(config => config.userId === userId)
      .sort(
        (left, right) =>
          left.sortOrder - right.sortOrder ||
          left.createdAt.getTime() - right.createdAt.getTime()
      );
  }
  return db.select().from(aiConfigs).where(eq(aiConfigs.userId, userId)).orderBy(aiConfigs.sortOrder, aiConfigs.createdAt);
}

export async function getAiConfigById(id: number) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) return undefined;
    return memoryStore.aiConfigs.find(config => config.id === id);
  }
  const result = await db.select().from(aiConfigs).where(eq(aiConfigs.id, id)).limit(1);
  return result[0];
}

export async function getAiConfigByIdForUser(id: number, userId: number) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) return undefined;
    seedDevAiConfigs(userId);
    return memoryStore.aiConfigs.find(
      config => config.id === id && config.userId === userId
    );
  }
  const result = await db
    .select()
    .from(aiConfigs)
    .where(and(eq(aiConfigs.id, id), eq(aiConfigs.userId, userId)))
    .limit(1);
  return result[0];
}

export async function createAiConfig(config: InsertAiConfig) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) throw new Error("DB not available");
    const timestamp = new Date();
    const record: AiConfig = {
      id: memoryStore.nextAiConfigId++,
      userId: config.userId,
      name: config.name,
      provider: config.provider,
      model: config.model,
      apiKey: config.apiKey,
      apiBase: config.apiBase ?? null,
      systemPrompt: config.systemPrompt ?? null,
      avatar: config.avatar ?? null,
      color: config.color ?? null,
      enabled: config.enabled ?? true,
      sortOrder: config.sortOrder ?? 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    memoryStore.aiConfigs.push(record);
    persistMemoryStore();
    return record;
  }
  const result = await db.insert(aiConfigs).values(config);
  return result[0];
}

export async function updateAiConfig(id: number, userId: number, data: Partial<InsertAiConfig>) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) throw new Error("DB not available");
    const config = memoryStore.aiConfigs.find(
      item => item.id === id && item.userId === userId
    );
    if (!config) return;
    Object.assign(config, pickDefined(data), { updatedAt: new Date() });
    persistMemoryStore();
    return;
  }
  await db.update(aiConfigs).set(data).where(and(eq(aiConfigs.id, id), eq(aiConfigs.userId, userId)));
}

export async function deleteAiConfig(id: number, userId: number) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) throw new Error("DB not available");
    memoryStore.aiConfigs = memoryStore.aiConfigs.filter(
      config => !(config.id === id && config.userId === userId)
    );
    persistMemoryStore();
    return;
  }
  await db.delete(aiConfigs).where(and(eq(aiConfigs.id, id), eq(aiConfigs.userId, userId)));
}

// ==================== Sessions ====================

export async function getSessionsByUserId(userId: number) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) return [];
    return sortByUpdatedAtDesc(
      memoryStore.sessions.filter(session => session.userId === userId)
    );
  }
  return db.select().from(sessions).where(eq(sessions.userId, userId)).orderBy(desc(sessions.updatedAt));
}

export async function getSessionById(id: number) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) return undefined;
    return memoryStore.sessions.find(session => session.id === id);
  }
  const result = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
  return result[0];
}

export async function getSessionByIdForUser(id: number, userId: number) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) return undefined;
    return memoryStore.sessions.find(
      session => session.id === id && session.userId === userId
    );
  }
  const result = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.id, id), eq(sessions.userId, userId)))
    .limit(1);
  return result[0];
}

export async function createSession(session: InsertSession) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) throw new Error("DB not available");
    const timestamp = new Date();
    const record: Session = {
      id: memoryStore.nextSessionId++,
      userId: session.userId,
      title: session.title ?? "新对话",
      mode: session.mode ?? "chat",
      participantIds: session.participantIds ?? null,
      debaterAId: session.debaterAId ?? null,
      debaterBId: session.debaterBId ?? null,
      debaterCId: session.debaterCId ?? null,
      debaterCRole: session.debaterCRole ?? null,
      debateRounds: session.debateRounds ?? 50,
      currentRound: session.currentRound ?? 0,
      debateStatus: session.debateStatus ?? "idle",
      debateTopic: session.debateTopic ?? null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    memoryStore.sessions.push(record);
    persistMemoryStore();
    return record.id;
  }
  const result = await db.insert(sessions).values(session);
  const insertId = (result as unknown as { insertId: number }[])[0]?.insertId ?? (result as unknown as { insertId: number }).insertId;
  return insertId as number;
}

export async function updateSession(id: number, data: Partial<InsertSession>) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) throw new Error("DB not available");
    const session = memoryStore.sessions.find(item => item.id === id);
    if (!session) return;
    Object.assign(session, pickDefined(data), { updatedAt: new Date() });
    persistMemoryStore();
    return;
  }
  await db.update(sessions).set(data).where(eq(sessions.id, id));
}

export async function deleteSession(id: number, userId: number) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) throw new Error("DB not available");
    memoryStore.sessions = memoryStore.sessions.filter(
      session => !(session.id === id && session.userId === userId)
    );
    memoryStore.messages = memoryStore.messages.filter(
      message => message.sessionId !== id
    );
    persistMemoryStore();
    return;
  }
  await db.delete(sessions).where(and(eq(sessions.id, id), eq(sessions.userId, userId)));
  await db.delete(messages).where(eq(messages.sessionId, id));
}

// ==================== Messages ====================

export async function getMessagesBySessionId(sessionId: number) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) return [];
    return sortByCreatedAtAsc(
      memoryStore.messages.filter(message => message.sessionId === sessionId)
    );
  }
  return db.select().from(messages).where(eq(messages.sessionId, sessionId)).orderBy(messages.createdAt);
}

export async function createMessage(message: InsertMessage) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) throw new Error("DB not available");
    const record: Message = {
      id: memoryStore.nextMessageId++,
      sessionId: message.sessionId,
      role: message.role,
      content: message.content,
      aiConfigId: message.aiConfigId ?? null,
      aiName: message.aiName ?? null,
      aiAvatar: message.aiAvatar ?? null,
      aiColor: message.aiColor ?? null,
      debateSide: message.debateSide ?? null,
      roundNumber: message.roundNumber ?? null,
      createdAt: new Date(),
    };
    memoryStore.messages.push(record);
    persistMemoryStore();
    return record.id;
  }
  const result = await db.insert(messages).values(message);
  const insertId = (result as unknown as { insertId: number }[])[0]?.insertId ?? (result as unknown as { insertId: number }).insertId;
  return insertId as number;
}

export async function updateMessage(id: number, data: Partial<InsertMessage>) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) throw new Error("DB not available");
    const message = memoryStore.messages.find(item => item.id === id);
    if (!message) return;
    Object.assign(message, pickDefined(data));
    persistMemoryStore();
    return;
  }
  await db.update(messages).set(data).where(eq(messages.id, id));
}

export async function deleteMessage(id: number) {
  const db = await getDb();
  if (!db) {
    if (!isMemoryMode()) throw new Error("DB not available");
    memoryStore.messages = memoryStore.messages.filter(item => item.id !== id);
    persistMemoryStore();
    return;
  }
  await db.delete(messages).where(eq(messages.id, id));
}
