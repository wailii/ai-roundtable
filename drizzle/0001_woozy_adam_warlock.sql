CREATE TABLE `ai_configs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`name` varchar(100) NOT NULL,
	`provider` varchar(50) NOT NULL,
	`model` varchar(100) NOT NULL,
	`apiKey` text NOT NULL,
	`apiBase` varchar(500),
	`systemPrompt` text,
	`avatar` varchar(10),
	`color` varchar(20),
	`enabled` boolean NOT NULL DEFAULT true,
	`sortOrder` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `ai_configs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `messages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`role` enum('user','assistant') NOT NULL,
	`content` text NOT NULL,
	`aiConfigId` int,
	`aiName` varchar(100),
	`aiAvatar` varchar(10),
	`aiColor` varchar(20),
	`debateSide` enum('A','B'),
	`roundNumber` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`title` varchar(200) NOT NULL DEFAULT '新对话',
	`mode` enum('chat','debate') NOT NULL DEFAULT 'chat',
	`participantIds` json DEFAULT ('[]'),
	`debaterAId` int,
	`debaterBId` int,
	`debateRounds` int DEFAULT 50,
	`currentRound` int DEFAULT 0,
	`debateStatus` enum('idle','running','paused','finished') DEFAULT 'idle',
	`debateTopic` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `sessions_id` PRIMARY KEY(`id`)
);
