/* 모각실: 완료 알림을 누르면 열려 있는 탭으로 돌아가거나 앱을 연다. */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if ('focus' in client) {
          try {
            await client.focus();
            return;
          } catch {
            /* 다음 창 시도 */
          }
        }
      }
      if (clients.openWindow) {
        const target = (event.notification.data && event.notification.data.url) || self.registration.scope;
        await clients.openWindow(target);
      }
    })(),
  );
});
