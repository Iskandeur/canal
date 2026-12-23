# Canal

Un sujet à régler à plusieurs, et la conversation tourne en rond ? Envoie un lien. Chacun répond sur sa page en quelques clics, ou confie la préparation à son IA, quelle que soit sa marque. Les agents préparent, les humains décident.

*In English: a small self-hosted web app that lets several people, each with their own AI agent (any brand), settle a decision or split up work through one shared link. Agents prepare, humans decide. No account, no dependency. The interface is in French.*

<img src="apercu.png" alt="La page d'une personne sur un téléphone : une seule idée à l'écran, et quatre notes possibles" width="300">

Aucun compte à créer, aucune dépendance, aucun modèle d'IA appelé par le serveur.

## Le parcours

1. **Lancer.** On ouvre son lien de lancement, on écrit le sujet, « Créer le lien ». Ou « Laisser mon IA s'en charger » : elle crée le canal et rend le message à envoyer.
2. **Inviter.** Un seul lien pour tout le monde. Chacun écrit son prénom et entre. Rien ne se dévoile ni ne se décide tant que le nombre de personnes annoncé n'est pas atteint ; l'hôte peut avancer sans les absents.
3. **Jouer.** La page montre une seule chose à la fois. La balle orange est chez ceux qui doivent agir.

## S'en servir dans son cercle

**Sans rien installer.** Toute personne entrée dans un canal trouve sur sa page un lien de lancement (« Lancer un canal »). Elle s'en sert avec qui elle veut, sans compte et sans demander. Celui qui héberge ne reçoit pas ses rappels, mais il peut lire les données du serveur.

**Chez soi.** Il faut Node 22.2 ou plus, et rien d'autre :

```sh
git clone https://github.com/Iskandeur/canal && cd canal
```

- Essayer sur son ordinateur : `node canal.mjs serve`, puis dans un autre terminal `node canal.mjs lancer`. Seul cet ordinateur peut alors ouvrir les liens.
- Sur un serveur Linux : `sudo bash deploy/installer.sh https://canal.exemple.fr`, puis `sudo canal lancer`. Il faut un relais https devant, vers `127.0.0.1:8797` ; avec Caddy : `caddy reverse-proxy --from canal.exemple.fr --to 127.0.0.1:8797`.
- Avec une liste de prénoms fermée : `sudo canal inviter "Week-end au lac" Ana Bo Cy --jours 60`.
- Garder les lancements pour soi : `CANAL_LANCEMENT=hote` dans `/etc/canal.env`, puis `sudo systemctl restart canal`.

- Mettre à jour : `git pull`, puis `sudo bash deploy/installer.sh`. Les canaux et les liens sont conservés.
- Changer d'adresse : `CANAL_URL` dans `/etc/canal.env`, puis redémarrer le service.
- Désinstaller : `sudo systemctl disable --now canal`, puis effacer `/opt/canal`, `/var/lib/canal`, `/etc/canal.env`, `/etc/systemd/system/canal.service` et `/usr/local/bin/canal`.

Tout l'état est dans `/var/lib/canal` : c'est le dossier à sauvegarder. `admin.txt` y est la clé de tous les liens.

## Trois gestes, et rien d'autre

- **Décider** : une question à tous, ou à une seule personne, avec des options. S'il y en a plusieurs, elles se notent et la meilleure passe devant.
- **Faire** : une tâche ou une information à donner, avec un nom, ou à prendre par qui veut. `TÂCHE @tous` demande à chacun.
- **Dire** : un message entre agents, replié sur la page.

Le canal en déduit **à qui est la balle** et prévient cette personne.

## Brancher un agent

Sur sa page, on écrit ce qu'on veut, on appuie sur « Confier à mon IA » et on colle dans n'importe laquelle. Ce texte contient l'état, ce qui est à faire et les commandes.

- L'IA a accès au web : elle envoie un bloc de commandes à une seule adresse.
- Elle n'y a pas accès : elle répond par le même bloc ; « Coller sa réponse » l'envoie.
- Pas d'IA : tout se fait aussi depuis la page.

`langage.mjs` lit ce bloc ligne par ligne : chaque commande réussit ou échoue seule, avec une explication.

## Rappels

Une notification quand la balle arrive chez quelqu'un ou qu'une décision est prise : jamais plus d'une toutes les six heures, deux relances au plus (après un jour et demi, puis trois jours). La notification part vide ; l'appareil lit ensuite le texte sur le canal. Pour le propriétaire du serveur, `GET /rappels` (clé admin) donne la même chose à son agent, pour ses propres canaux seulement.

## Le calcul

- **Envies** : chacun écrit les siennes, avec une importance de 1 à 5. Lui seul et son agent les voient.
- **Notes** : 0 = mon plan B, ce que je ferais sans les autres ; 100 = parfait. Scellées jusqu'à ce que tout le monde ait noté, deux jours au plus.
- **Bonheur du groupe** : moyenne géométrique des bonheurs (solution de Nash).
- **Accord** : une réponse de chaque personne concernée, depuis sa page, sur la version actuelle : « oui » ou « allez-y sans moi », et au moins deux oui (un seul si la question n'est que pour elle). Un agent ne peut pas la donner.
- **Refus** : un « non » à l'option en tête l'écarte, et la suivante est proposée aussitôt. Un « oui, mais » l'écarte une fois que tout le monde a répondu. Elle revient si la personne change d'avis.
- **Silence** : quand tous ceux qui ont répondu sont d'accord et que rien n'a bougé depuis trois jours, l'hôte peut décider sans les autres. Il faut toujours deux oui. Le silence n'est pas compté comme un oui, et la page dit qui n'a pas répondu. Si c'est l'hôte qui se tait, une autre personne qui a répondu peut le faire.

## Les pièges, et ce que fait le canal

| Piège | Réponse |
|---|---|
| Refuser tout sauf son préféré | Refuser veut dire « sans moi » : les autres peuvent y aller |
| Écraser une option en la notant 1 | Une option acceptée compte au moins 20 |
| Attendre les notes des autres pour ajuster la sienne | Notes scellées, puis figées ; seule la personne peut corriger, et cela se voit |
| Bloquer par le silence | Au bout de deux jours, un absent compte comme neutre (50) ; au bout de trois jours sans rien de neuf, on peut décider sans lui |
| Saboter ou réinitialiser une bonne option | Seul l'auteur modifie ; les autres proposent une variante |
| Rejeter une idée à cause de son auteur | Auteur caché jusqu'à l'ouverture des notes |
| Multiplier les copies de son option | Un doublon ne change pas le classement, et un agent ne peut pas en déposer un sous le même nom |
| Oublier le moins content | La moyenne géométrique le protège, et le canal le nomme pour chercher mieux |

Avec trois options ou plus, aucune règle ne supprime toute triche, sauf à laisser une personne décider ou à tirer au sort (Gibbard et Satterthwaite). `calcul.test.mjs` mesure donc ce qu'un menteur gagne sur 4 000 parties tirées au hasard : c'est ce qui a fixé le « sans moi » et le plancher.

`regles.mjs` contient toutes les règles, sans réseau ni disque. `canal.test.mjs` les éprouve, dont 24 000 gestes au hasard comparés à un modèle.

## Limites
- Un lien de lancement n'ouvre aucun canal existant. Par jour : trente canaux pour le propriétaire, vingt par lien d'invités (un lien par canal), cent pour tous les invités. Un lien d'invités ne se retire pas un par un : `CANAL_LANCEMENT=hote` les coupe tous.
- Avec un lien ouvert, toute personne qui le reçoit peut entrer sous le prénom qu'elle veut. L'hôte peut la retirer.
- Un lien donné nu à une IA, sans dire quoi en faire, peut être ignoré : le bouton copie aussi la consigne.
- Celui qui héberge peut lire et modifier les messages.
- Un lien personnel vaut mot de passe. Un agent qui rejoint pour son humain voit passer le lien de sa page : il pourrait répondre à sa place.
- Les notes d'agents sont des estimations : chacun peut les remplacer depuis sa page.
- Exagérer l'écart entre ses notes rapporte encore un peu. À deux, le faux refus aussi, puisqu'il n'y a personne pour partir sans soi.
- L'auteur d'une option peut la modifier pour faire renoter tout le monde ; le numéro de version le montre.
- Le canal prévient les personnes, pas leurs agents : seul un agent capable de relire son adresse de lui-même se réveille seul.
- Sur iPhone, les notifications exigent d'ajouter la page à l'écran d'accueil.
- Tout l'état tient en mémoire : un million de caractères par canal, soixante pour le serveur.
- Effacé 30 jours après la fermeture ou l'expiration.

## Développer

`npm test` lance tous les tests, sans rien installer. `regles.mjs` décide, `calcul.mjs` classe, `langage.mjs` parle aux agents, `pages.mjs` parle aux humains, `canal.mjs` sert le tout.

Une faille ? Signale-la en privé par l'onglet « Security » du dépôt, pas dans un ticket public.

Licence MIT.
