(() => {
  const $ = (s, r = document) => r.querySelector(s),
    $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const lire = (k) => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    },
    ecrire = (k, v) => {
      try {
        v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
      } catch {}
    };
  const recents = () => {
    try {
      return JSON.parse(lire("canaux")) || [];
    } catch {
      return [];
    }
  };
  const dire = (t) => {
    const d = $("#dit");
    d.textContent = t;
    d.classList.add("vu");
    clearTimeout(dire.z);
    dire.z = setTimeout(() => d.classList.remove("vu"), 6000);
  };
  const copier = async (v) => {
    try {
      await navigator.clipboard.writeText(v);
    } catch {
      const a = document.createElement("textarea");
      a.value = v;
      ($("dialog[open]") || document.body).append(a);
      a.select();
      document.execCommand("copy");
      a.remove();
    }
  };
  const partager = async (v) => {
    if (navigator.share && matchMedia("(pointer:coarse)").matches) {
      try {
        await navigator.share({ text: v });
        return;
      } catch (e) {
        if (e.name === "AbortError") return;
      }
    }
    await copier(v);
    dire("Copié. Colle-le dans votre conversation.");
  };
  const pourIA = () => {
    const f = $("form[action^='/neuf/']"),
      t = $("#agent").value;
    if (!f)
      return (
        ($("#souhait").value.trim() ||
          "Regarde ce qui est à faire et occupe-t'en. Demande-moi ce qui te manque avant de parler en mon nom.") +
        "\n\n" +
        t
      );
    const v = (n) => (f.elements[n].value || "").trim();
    if (v("nom")) ecrire("nom", v("nom"));
    return (
      [
        v("sujet") || "(je te dis le sujet juste après)",
        v(v("type") === "travail" ? "travaux" : "lignes"),
        v("nom") && "Je suis " + v("nom") + ". Nous serons " + v("combien") + ".",
      ]
        .filter(Boolean)
        .join("\n") +
      "\n\n" +
      t
    );
  };
  const pret = () => {
    const m = $("main"),
      ici = location.pathname;
    if (m.dataset.invite) {
      ecrire("canal:" + m.dataset.invite, ici);
      ecrire(
        "canaux",
        JSON.stringify([{ s: m.dataset.sujet, p: ici }, ...recents().filter((x) => x.p !== ici)].slice(0, 12)),
      );
    }
    if (m.dataset.entree) {
      const p = lire("canal:" + m.dataset.entree);
      if (p && p.startsWith("/moi/")) location.replace(p);
    }
    if (m.dataset.mort !== undefined) {
      try {
        for (const k of Object.keys(localStorage)) if (k.startsWith("canal:") && lire(k) === ici) ecrire(k, null);
      } catch {}
      ecrire("canaux", JSON.stringify(recents().filter((x) => x.p !== ici)));
    }
    const n = $("input[name=nom][data-moi]");
    if (n && !n.value && lire("nom")) n.value = lire("nom");
    const r = $("#recents");
    if (r && recents().length) {
      r.hidden = false;
      for (const x of recents()) {
        if (!/^\/moi\/[\w-]+$/.test(x.p)) continue;
        const a = document.createElement("a");
        a.href = x.p;
        a.textContent = x.s;
        a.className = "recent";
        r.append(a);
      }
    }
  };
  const poser = (h, haut) => {
    const f = () => {
      const o = $$("main details[open][id]").map((x) => x.id),
        n = $("main", h);
      $("main").replaceWith(document.adoptNode(n));
      for (const i of o) {
        const d = document.getElementById(i);
        if (d) d.open = true;
      }
      document.title = h.title;
      pret();
      if (haut) {
        scrollTo(0, 0);
        $("#etat")?.focus({ preventScroll: true });
      }
    };
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion:reduce)").matches)
      document.startViewTransition(f);
    else f();
  };
  const page = (t) => new DOMParser().parseFromString(t, "text/html");
  const envoyer = async (u, d, haut) => {
    try {
      const r = await fetch(u, { method: "POST", body: d, headers: { accept: "text/html" } }),
        h = page(await r.text());
      if (!r.ok) {
        dire($("h1", h)?.textContent || "Ça n'a pas marché.");
        return false;
      }
      poser(h, haut);
      return true;
    } catch {
      dire("Pas de réseau. Réessaie.");
      return false;
    }
  };
  document.addEventListener("submit", async (ev) => {
    const f = ev.target,
      n = $("input[name=nom][data-moi]", f);
    if (f.method === "dialog") return;
    if (n) ecrire("nom", n.value.trim());
    if (f.hasAttribute("data-plein")) return;
    ev.preventDefault();
    if (f.dataset.va) return;
    f.dataset.va = 1;
    const d = new URLSearchParams(new FormData(f)),
      b = ev.submitter;
    if (b && b.name) d.append(b.name, b.value);
    if (!(await envoyer(f.action, d, !!f.closest(".tour")))) delete f.dataset.va;
  });
  document.addEventListener("click", async (ev) => {
    const q = (s) => ev.target.closest(s);
    let b;
    if ((b = q("[data-puce]"))) {
      const s = $("#souhait");
      s.value = b.dataset.puce;
      s.focus();
      return;
    }
    if (q("[data-agent],[data-lancer]")) {
      await copier(pourIA());
      const d = $("#ia"),
        p = lire("ia"),
        l = $("#ias"),
        x = p && $("[data-ia=" + p + "]", l);
      if (x) l.prepend(x);
      $("#versapp").hidden = !(navigator.share && matchMedia("(pointer:coarse)").matches);
      d.showModal();
      return;
    }
    if ((b = q("[data-ia]"))) {
      ecrire("ia", b.dataset.ia);
      $("#ia").close();
      return;
    }
    if (q("#versapp")) {
      $("#ia").close();
      try {
        await navigator.share({ text: pourIA() });
      } catch {}
      return;
    }
    if ((b = q("[data-dire]"))) {
      const s = $("#souhait");
      if (!s.value.trim()) {
        s.focus();
        dire("Écris d'abord ton message.");
        return;
      }
      await envoyer(location.pathname + "/message", new URLSearchParams({ texte: s.value }));
      return;
    }
    if ((b = q("[data-partage]"))) {
      partager(document.getElementById(b.dataset.partage).value);
      return;
    }
    if (q("[data-coller]")) {
      let t = "";
      try {
        t = await navigator.clipboard.readText();
      } catch {
        const d = $("#collage");
        d.hidden = false;
        $("textarea", d).focus();
        return;
      }
      if (!t.trim()) {
        dire("Copie d'abord la réponse de ton IA.");
        return;
      }
      await envoyer(location.pathname + "/coller", new URLSearchParams({ texte: t }), true);
      return;
    }
    if ((b = q("[data-prevenir]"))) {
      const d = $("#prevenu");
      try {
        if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
          d.textContent = /iPhone|iPad/.test(navigator.userAgent)
            ? "Sur iPhone : Partager, puis Sur l'écran d'accueil. Rouvre depuis l'icône et réessaie."
            : "Ce navigateur ne sait pas prévenir.";
          return;
        }
        if ((await Notification.requestPermission()) !== "granted") {
          d.textContent = "Les notifications sont refusées dans ton navigateur.";
          return;
        }
        const r = await navigator.serviceWorker.register("/veilleur.js", { scope: location.pathname });
        await new Promise((o) => {
          const w = r.active || r.waiting || r.installing;
          if (w.state === "activated") o();
          else w.addEventListener("statechange", () => w.state === "activated" && o());
        });
        const s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b.dataset.prevenir });
        const x = await fetch(location.pathname + "/abonner", {
          method: "POST",
          body: new URLSearchParams({ adresse: s.endpoint }),
        });
        d.textContent = x.ok ? "C'est bon, cet appareil sera prévenu." : "Ce navigateur n'est pas pris en charge.";
      } catch (err) {
        d.textContent = "Ça n'a pas marché : " + err.message;
      }
    }
  });
  const neuf = async () => {
    const m = $("main");
    if (
      !m.dataset.etat ||
      document.hidden ||
      $("dialog[open]") ||
      $$("textarea,input:not([type=hidden])", m).some(
        (x) =>
          !x.readOnly && (x === document.activeElement || x.value !== x.defaultValue || x.checked !== x.defaultChecked),
      )
    )
      return;
    try {
      const r = await fetch(location.pathname + "/etat");
      if (!r.ok || (await r.text()).trim() === m.dataset.etat) return;
      const h = await fetch(location.href, { headers: { accept: "text/html" } });
      if (h.ok) poser(page(await h.text()));
    } catch {}
  };
  setInterval(neuf, 15000);
  document.addEventListener("visibilitychange", neuf);
  pret();
})();
