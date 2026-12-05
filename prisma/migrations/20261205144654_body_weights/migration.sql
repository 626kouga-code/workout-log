-- CreateTable
CREATE TABLE `body_weights` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `measured_on` DATE NOT NULL,
    `weight_kg` DECIMAL(5, 1) NOT NULL,
    `body_fat_pct` DECIMAL(4, 1) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `body_weights_user_id_measured_on_key`(`user_id`, `measured_on`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `body_weights` ADD CONSTRAINT `body_weights_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
