#!/bin/bash
# Installe ou met à jour Canal sur un serveur Linux avec systemd et Node 22.2 ou plus. En root :
#   bash deploy/installer.sh https://canal.exemple.fr
# L'adresse n'est utile que la première fois. Il faut un relais https devant (Caddy, nginx, tunnel...) vers 127.0.0.1:8797.
set -euo pipefail; cd "$(dirname "$0")/.."
[ "$(id -u)" = 0 ] || { echo "À lancer en root."; exit 1; }
env -i PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 2) ? 0 : 1)' 2>/dev/null || { echo "Il faut Node 22.2 ou plus, dans /usr/bin ou /usr/local/bin (pas seulement par nvm)."; exit 1; }
if [ ! -f /etc/canal.env ]; then
  [[ "${1:-}" =~ ^https://[A-Za-z0-9.-]+$ ]] || { echo "Donne l'adresse publique : bash deploy/installer.sh https://canal.exemple.fr"; exit 1; }
  printf 'CANAL_DOSSIER=/var/lib/canal\nCANAL_PORT=8797\nCANAL_URL=%s\n# invites : toute personne entrée dans un canal peut en lancer. hote : toi seul.\nCANAL_LANCEMENT=invites\n' "$1" > /etc/canal.env; chmod 0644 /etc/canal.env
fi
id canal >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin canal
install -d -m 0755 /opt/canal; install -m 0644 canal.mjs regles.mjs calcul.mjs langage.mjs pousser.mjs pages.mjs navigateur.js veilleur.js style.css /opt/canal/
install -m 0644 deploy/canal.service /etc/systemd/system/canal.service; systemctl daemon-reload; systemctl enable --quiet canal; systemctl restart canal
# La commande `canal` : root, ou un utilisateur à qui on a copié la clé dans ~/.config/canal/admin.txt.
cat > /usr/local/bin/canal <<'FIN'
#!/bin/sh
set -a; . /etc/canal.env; D="$(getent passwd "$(id -u)" | cut -d: -f6)/.config/canal"
if [ -r "$D/admin.txt" ]; then CANAL_DOSSIER="$D"; elif [ "$(id -u)" != 0 ]; then echo "Lance cette commande avec sudo." >&2; exit 1; fi
exec node /opt/canal/canal.mjs "$@"
FIN
chmod 0755 /usr/local/bin/canal
. /etc/canal.env; curl -fsS --retry 15 --retry-delay 1 --retry-connrefused "http://127.0.0.1:$CANAL_PORT/sante"; systemctl is-active canal
echo "Installé. Ton lien pour lancer un canal : sudo canal lancer"
