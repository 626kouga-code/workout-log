-- CreateTable
CREATE TABLE `routines` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `name` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `routines_user_id_updated_at_idx`(`user_id`, `updated_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `routine_items` (
    `id` CHAR(36) NOT NULL,
    `routine_id` CHAR(36) NOT NULL,
    `exercise_id` CHAR(36) NOT NULL,
    `sort_order` SMALLINT NOT NULL,
    `target_sets` SMALLINT NOT NULL,
    `target_reps` SMALLINT NULL,
    `target_weight_kg` DECIMAL(6, 2) NULL,
    `rest_seconds` SMALLINT NOT NULL DEFAULT 90,

    INDEX `routine_items_exercise_id_idx`(`exercise_id`),
    UNIQUE INDEX `routine_items_routine_id_sort_order_key`(`routine_id`, `sort_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `routines` ADD CONSTRAINT `routines_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routine_items` ADD CONSTRAINT `routine_items_routine_id_fkey` FOREIGN KEY (`routine_id`) REFERENCES `routines`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `routine_items` ADD CONSTRAINT `routine_items_exercise_id_fkey` FOREIGN KEY (`exercise_id`) REFERENCES `exercises`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
