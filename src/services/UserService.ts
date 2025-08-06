import { PrismaClient, User } from '@prisma/client';
import { logger } from '../utils/logger.js';

export interface CreateUserData {
  telegramId: bigint;
  username?: string;
  firstName?: string;
  languageCode?: string;
}

export class UserService {
  constructor(private prisma: PrismaClient) {}

  /**
   * Найти пользователя по Telegram ID
   */
  async findByTelegramId(telegramId: bigint): Promise<User | null> {
    try {
      return await this.prisma.user.findUnique({
        where: { telegramId }
      });
    } catch (error) {
      logger.error('Error finding user by telegram ID', { error, telegramId });
      throw error;
    }
  }

  /**
   * Найти или создать пользователя
   */
  async findOrCreateUser(userData: CreateUserData): Promise<User> {
    try {
      // Попытаться найти существующего пользователя
      let user = await this.findByTelegramId(userData.telegramId);
      
      if (user) {
        // Обновить данные пользователя если они изменились
        const updateData: Partial<CreateUserData> = {};
        
        if (userData.username !== user.username) {
          updateData.username = userData.username;
        }
        
        if (userData.firstName !== user.firstName) {
          updateData.firstName = userData.firstName;
        }
        
        if (userData.languageCode !== user.languageCode) {
          updateData.languageCode = userData.languageCode;
        }

        if (Object.keys(updateData).length > 0) {
          user = await this.prisma.user.update({
            where: { id: user.id },
            data: updateData
          });
          
          logger.info('User data updated', { userId: user.id, updateData });
        }

        return user;
      }

      // Создать нового пользователя
      user = await this.prisma.user.create({
        data: {
          telegramId: userData.telegramId,
          username: userData.username,
          firstName: userData.firstName,
          languageCode: userData.languageCode || 'ru'
        }
      });

      logger.info('New user created', { 
        userId: user.id, 
        telegramId: userData.telegramId,
        username: userData.username 
      });

      return user;

    } catch (error) {
      logger.error('Error in findOrCreateUser', { error, userData });
      throw error;
    }
  }

  /**
   * Обновить данные пользователя
   */
  async updateUser(userId: number, updateData: Partial<CreateUserData>): Promise<User> {
    try {
      const user = await this.prisma.user.update({
        where: { id: userId },
        data: updateData
      });

      logger.info('User updated', { userId, updateData });
      return user;

    } catch (error) {
      logger.error('Error updating user', { error, userId, updateData });
      throw error;
    }
  }

  /**
   * Установить премиум статус
   */
  async setPremiumStatus(userId: number, premiumUntil: Date | null): Promise<User> {
    try {
      const user = await this.prisma.user.update({
        where: { id: userId },
        data: { premiumUntil }
      });

      logger.info('Premium status updated', { userId, premiumUntil });
      return user;

    } catch (error) {
      logger.error('Error setting premium status', { error, userId, premiumUntil });
      throw error;
    }
  }

  /**
   * Проверить премиум статус
   */
  async isPremiumUser(userId: number): Promise<boolean> {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { premiumUntil: true }
      });

      if (!user?.premiumUntil) {
        return false;
      }

      return user.premiumUntil > new Date();

    } catch (error) {
      logger.error('Error checking premium status', { error, userId });
      return false;
    }
  }

  /**
   * Получить статистику пользователей
   */
  async getUserStats() {
    try {
      const [total, active, premium] = await Promise.all([
        // Общее количество пользователей
        this.prisma.user.count(),
        
        // Активные пользователи (последние 30 дней)
        this.prisma.user.count({
          where: {
            updatedAt: {
              gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
            }
          }
        }),
        
        // Премиум пользователи
        this.prisma.user.count({
          where: {
            premiumUntil: {
              gt: new Date()
            }
          }
        })
      ]);

      return {
        total,
        active,
        premium,
        premiumRate: total > 0 ? (premium / total * 100).toFixed(2) : '0'
      };

    } catch (error) {
      logger.error('Error getting user stats', { error });
      throw error;
    }
  }

  /**
   * Удалить пользователя и все его данные (GDPR)
   */
  async deleteUser(userId: number): Promise<void> {
    try {
      await this.prisma.user.delete({
        where: { id: userId }
      });

      logger.info('User deleted', { userId });

    } catch (error) {
      logger.error('Error deleting user', { error, userId });
      throw error;
    }
  }
} 