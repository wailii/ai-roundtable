CREATE TABLE `workspace_settings` (
	`userId` int NOT NULL,
	`contextRounds` int NOT NULL DEFAULT 5,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `workspace_settings_userId` PRIMARY KEY(`userId`)
);
ALTER TABLE `sessions` ADD `debaterCId` int;
ALTER TABLE `sessions` ADD `debaterCRole` enum('gap_finder','judge','summarizer');
ALTER TABLE `messages` MODIFY COLUMN `debateSide` enum('A','B','C');
