ALTER TABLE `claude_calls` ADD `cache_write_tokens` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `claude_calls` ADD `cache_read_tokens` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `claude_calls` ADD `settled` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `recipes` ADD `looked_at` integer;