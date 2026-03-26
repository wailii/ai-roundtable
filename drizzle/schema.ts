import {
  boolean,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// AI 配置表：每个用户可以配置多个 AI
export const aiConfigs = mysqlTable("ai_configs", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  name: varchar("name", { length: 100 }).notNull(), // 显示名称，如"豆包"
  provider: varchar("provider", { length: 50 }).notNull(), // doubao | kimi | deepseek | qwen | ernie | gpt | claude | gemini | custom
  model: varchar("model", { length: 100 }).notNull(), // 模型 ID
  apiKey: text("apiKey").notNull(), // 加密存储的 API Key
  apiBase: varchar("apiBase", { length: 500 }), // 自定义 API Base URL（可选）
  systemPrompt: text("systemPrompt"), // 自定义人设 system prompt
  avatar: varchar("avatar", { length: 500 }), // emoji / 图片 URL
  color: varchar("color", { length: 20 }), // 主题颜色
  enabled: boolean("enabled").default(true).notNull(),
  sortOrder: int("sortOrder").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type AiConfig = typeof aiConfigs.$inferSelect;
export type InsertAiConfig = typeof aiConfigs.$inferInsert;

export const workspaceSettings = mysqlTable("workspace_settings", {
  userId: int("userId").primaryKey().notNull(),
  contextRounds: int("contextRounds").default(5).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type WorkspaceSettings = typeof workspaceSettings.$inferSelect;
export type InsertWorkspaceSettings = typeof workspaceSettings.$inferInsert;

// 会话表：一次聊天或辩论对应一个会话
export const sessions = mysqlTable("sessions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  title: varchar("title", { length: 200 }).notNull().default("新对话"),
  mode: mysqlEnum("mode", ["chat", "debate"]).default("chat").notNull(),
  // 聊天模式：参与的 AI ID 列表和顺序（JSON 字符串存储）
  participantIds: text("participantIds"),
  // 辩论模式：正方和反方 AI ID
  debaterAId: int("debaterAId"),
  debaterBId: int("debaterBId"),
  debaterCId: int("debaterCId"),
  debaterCRole: mysqlEnum("debaterCRole", [
    "gap_finder",
    "judge",
    "summarizer",
  ]),
  // 辩论轮数配置
  debateRounds: int("debateRounds").default(50),
  currentRound: int("currentRound").default(0),
  debateStatus: mysqlEnum("debateStatus", ["idle", "running", "paused", "finished"]).default("idle"),
  // 辩论话题
  debateTopic: text("debateTopic"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Session = typeof sessions.$inferSelect;
export type InsertSession = typeof sessions.$inferInsert;

// 消息表：每条消息（用户或 AI）
export const messages = mysqlTable("messages", {
  id: int("id").autoincrement().primaryKey(),
  sessionId: int("sessionId").notNull(),
  role: mysqlEnum("role", ["user", "assistant"]).notNull(),
  content: text("content").notNull(),
  aiConfigId: int("aiConfigId"), // 哪个 AI 发的（role=assistant 时有值）
  aiName: varchar("aiName", { length: 100 }), // AI 名称快照
  aiAvatar: varchar("aiAvatar", { length: 500 }), // AI 头像快照
  aiColor: varchar("aiColor", { length: 20 }), // AI 颜色快照
  // 辩论模式：标记正方/反方
  debateSide: mysqlEnum("debateSide", ["A", "B", "C"]),
  roundNumber: int("roundNumber"), // 辩论轮次
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Message = typeof messages.$inferSelect;
export type InsertMessage = typeof messages.$inferInsert;
