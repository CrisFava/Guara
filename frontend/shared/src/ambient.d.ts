/**
 * Stubs pros 2 módulos que só existem no app consumidor, não fazem parte
 * deste pacote — usados só internamente por NotificationsProvider e
 * FcmNotificationsProvider, nunca expostos pela API pública daqui (o app só
 * importa os componentes React, não o que eles importam por dentro). Servem
 * só pra esse pacote compilar/typecheckar sozinho; a precisão dos tipos não
 * afeta quem consome. Em runtime, uma vez copiado pro app real, o JS
 * compilado resolve esses imports pros arquivos de verdade dele
 * (src/queries/notification.queries.ts, src/services/fcm.service.ts).
 */
declare module '@/queries/notification.queries' {
  import type { Notification } from '@/models/notification.model';

  export const notificationKeys: {
    lists: () => readonly unknown[];
    unreadCount: () => readonly unknown[];
  };

  export function useNotificationsQuery(enabled: boolean): {
    data: Notification[] | undefined;
  };

  export function useUnreadNotificationCountQuery(enabled: boolean): {
    data: number | undefined;
  };

  export function useMarkNotificationReadMutation(): {
    mutate: (notificationId: string) => void;
  };
}

declare module '@/services/fcm.service' {
  export default class FcmService {
    static registerToken(token: string): Promise<void>;
  }
}
