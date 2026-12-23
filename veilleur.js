self.addEventListener("push", (e) =>
  e.waitUntil(
    fetch(self.registration.scope + "/rappel")
      .then((r) => r.json())
      .catch(() => ({ titre: "Canal", texte: "Quelque chose t'attend" }))
      .then((x) =>
        self.registration.showNotification(x.titre, {
          body: x.texte,
          icon: "/icone.png",
          tag: self.registration.scope,
        }),
      ),
  ),
);
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow(self.registration.scope));
});
