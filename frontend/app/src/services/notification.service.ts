import { httpsCallable } from 'firebase/functions';
import type { Notification } from 'frontend-shared/models/notification.model';
import { functions } from 'frontend-shared/utils/firebase.util';

export default class NotificationService {
  private static listCallable = httpsCallable<void, Notification[]>(
    functions,
    'listNotificationsHandler',
  );

  private static markReadCallable = httpsCallable<
    { notificationId: string },
    boolean
  >(functions, 'markNotificationReadHandler');

  private static unreadCountCallable = httpsCallable<void, { count: number }>(
    functions,
    'getUnreadNotificationCountHandler',
  );

  static async listNotifications(): Promise<Notification[]> {
    const r = await this.listCallable();
    return r.data;
  }

  static async markNotificationRead(notificationId: string): Promise<void> {
    await this.markReadCallable({ notificationId });
  }

  static async getUnreadCount(): Promise<number> {
    const r = await this.unreadCountCallable();
    return r.data.count;
  }
}
