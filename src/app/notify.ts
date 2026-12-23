const BASE = import.meta.env.BASE_URL || '/';

function asset(path: string): string {
  return `${BASE.replace(/\/?$/, '/')}${path.replace(/^\//, '')}`;
}

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  return notificationsSupported() ? Notification.permission : 'unsupported';
}

/** 설정에서 사용자가 알림을 켤 때만 호출한다. */
export async function requestNotificationPermission(): Promise<boolean> {
  if (!notificationsSupported()) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    const result = await Notification.requestPermission();
    return result === 'granted';
  } catch {
    return false;
  }
}

/** 탭이 백그라운드일 때 서비스 워커 알림으로 완료를 알린다. 차임은 이미 따로 재생된다. */
export async function showCompletionNotification(
  title: string,
  body: string,
  tag?: string,
): Promise<void> {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const icon = asset('icons/icon-192.png');
  const options: NotificationOptions = { body, icon, badge: icon, tag, silent: true };
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, { ...options, data: { url: BASE } });
        return;
      }
    }
  } catch {
    // 서비스 워커 알림 실패 시 아래 생성자로 폴백
  }
  try {
    new Notification(title, options);
  } catch {
    // 알림을 못 띄워도 타이머·기록은 계속 동작한다
  }
}
