-- CreateTable
CREATE TABLE `post_images` (
    `id` CHAR(36) NOT NULL,
    `post_id` CHAR(36) NULL,
    `user_id` CHAR(36) NOT NULL,
    `original_key` VARCHAR(255) NOT NULL,
    `thumbnail_key` VARCHAR(255) NOT NULL,
    `width` INTEGER NOT NULL,
    `height` INTEGER NOT NULL,
    `sort_order` SMALLINT NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `post_images_user_id_idx`(`user_id`),
    INDEX `post_images_post_id_created_at_idx`(`post_id`, `created_at`),
    UNIQUE INDEX `post_images_post_id_sort_order_key`(`post_id`, `sort_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `post_images` ADD CONSTRAINT `post_images_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
