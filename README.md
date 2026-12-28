# Arcanes — jeux de révision pour la classe

Plateforme de jeux multijoueurs en temps réel pour la classe. Le prof prépare ses **quiz à l'avance**,
puis choisit au lancement **avec quel jeu** les jouer. Premier jeu disponible : **l'Arène** (inspirée de
WayArena) — les élèves répondent pour charger leurs sorts, puis s'affrontent. D'autres jeux peuvent être
ajoutés sans toucher aux quiz ni au reste (voir « Ajouter un jeu »).

- **En ligne** : https://quiz.tirtho.ch (élèves) — https://quiz.tirtho.ch/prof (prof)
- **Élèves** : code + pseudo, sur PC (clavier)
- **Profs** : chacun son compte (sur invitation) et ses quiz ; éditeur, import Excel, lancement, vue spectateur,
  résultats détaillés

Suivi du projet : [journal de travail](docs/JOURNAL.md) · [roadmap et idées](docs/ROADMAP.md) · [passation (reprendre le projet)](docs/PASSATION.md)

## Lancer en local

```bash
npm install
ADMIN_PASSWORD=monmotdepasse npm start      # Windows PowerShell : $env:ADMIN_PASSWORD="..."; npm start
```

Puis ouvrir http://localhost:3000/prof. Sur le réseau de l'école, les élèves vont sur `http://<IP-de-ton-PC>:3000`.

## Comptes profs

Chaque prof a **son compte et ses propres quiz** ; il ne voit ni les quiz ni les parties des autres.

- **Premier compte** (administrateur) : à la première visite de `/prof`, le formulaire « Premier compte »
  demande le **code de mise en route** = la valeur de `ADMIN_PASSWORD` (l'ancien mot de passe prof). Les quiz
  déjà enregistrés sont rattachés à ce compte, après une copie de sauvegarde
  (`data/quizzes.avant-comptes.<date>.json`).
- **Inviter un collègue** : page « Comptes et invitations » (administrateurs) → « Créer un code ». Le code
  (8 caractères, sans 0/O ni 1/I/L) ne sert qu'une fois et vaut 14 jours. Le collègue clique sur « Créer mon
  compte » et choisit son mot de passe. Chaque nouveau compte reçoit le quiz de démonstration.
- **Mot de passe oublié** : un administrateur crée un **mot de passe provisoire** (affiché une seule fois) ;
  le prof doit en choisir un nouveau à sa connexion. Pas d'e-mail.
- Un administrateur peut aussi **désactiver** un compte (ses quiz sont gardés) ou nommer un autre administrateur.
- Connexion gardée 30 jours dans le navigateur. Changer de mot de passe, être réinitialisé ou désactivé
  déconnecte les autres appareils. Frein : 10 essais ratés par 10 minutes et par adresse IP.
- Fichiers : `data/accounts.json` (comptes, mots de passe hachés avec scrypt, invitations) et
  `data/secret.key` (clé qui signe les connexions, créée automatiquement — ne pas la partager).

**Erreurs des navigateurs** : chaque page (élève, prof, jeu) charge d'abord `public/js/erreurs.js`, qui envoie au
serveur les erreurs JavaScript et les fichiers qui ne chargent pas (au plus 8 par page). Si l'erreur cite un
fichier, il est retéléchargé pour noter ce que le navigateur reçoit vraiment (statut, type, début du contenu) :
c'est ce qui permettra de comprendre l'erreur « got '<' » (un `.js` qui reçoit une page HTML). Les
administrateurs les voient en bas de la page **Comptes** (« Tout effacer » pour vider). Fichier :
`data/erreurs-navigateur.json` (300 dernières).

`npm test` lance les tests unitaires (correction des questions, import Excel) puis les comptes (mise en route,
invitations, séparation des quiz, mots de passe), le rapport d'erreurs et une partie simulée (1 prof + 4 robots).

## Mise en ligne (Infomaniak)

Le site tourne sur l'hébergement Node.js Infomaniak (`quiz.tirtho.ch`). **Mettre à jour = cliquer sur
« Build » puis « Run » dans le Manager** : la commande de construction va chercher la dernière version sur
GitHub elle-même, sans aucune connexion SSH depuis l'extérieur.

Réglages du site dans le Manager (onglet Node.js) :

- **Commande de construction** (dépôt privé : remplacer `JETON` par un jeton GitHub en lecture seule) :

  ```
  [ -d .git ] || { git init -q && git remote add origin https://x-access-token:JETON@github.com/ThomasTirole/arcanes.git; }; git fetch --depth 1 origin main && git reset --hard FETCH_HEAD && npm install --omit=dev
  ```

  `git reset --hard` remplace uniquement les fichiers du projet : `data/` (les quiz) et `node_modules/` ne
  sont pas suivis par Git et restent intacts.
- **Commande de lancement** : `ADMIN_PASSWORD=… node server.js`. `ADMIN_PASSWORD` ne sert plus qu'à créer le
  premier compte administrateur (sans lui, le code de mise en route est `arcanes`).

`/api/status` indique la version en ligne, l'heure de démarrage (UTC) et le nombre de parties en cours.

Le déploiement automatique par GitHub Actions (`.github/workflows/deploy.yml`) est **désactivé** : Infomaniak
refuse les connexions SSH venant de GitHub. Il reste lançable à la main (onglet *Actions*) pour réessayer.

Le temps réel passe par Socket.io (WebSocket, avec repli automatique en long-polling si un proxy bloque).

## Le jeu « Arène »

1. Vague de questions plein écran (QCM ou choix multiples) → chaque réponse remplit les munitions.
2. Arène : vue du dessus (carte d'origine : dalles et blocs de pierre ; des cartes médiévales Kenney sont
   prêtes dans `maps.js` mais mises de côté),
   caméra qui suit le joueur + mini-carte. À 0 PV, le joueur est **étourdi** (stun).
3. Étourdi → 1 question pour revenir. Plus de munitions → 2 questions pour recharger. `R` = recharger volontairement.
4. Toutes les 45–75 s, nouvelle vague pour tout le monde (compteur « Prochain quiz »).
   Pendant ce **quiz général** (et celui du départ), le **temps de partie est arrêté** (« en pause » à côté de
   l'horloge) jusqu'à ce que tous les élèves concernés aient fini, au plus le temps maximal des questions.
5. Fin : podium (stuns), % de bonnes réponses de la classe, couronne du meilleur taux, rapport par question, export CSV.

| Sort | Touche | Effet | Munitions / bonne réponse |
|---|---|---|---|
| Éclair | 1 | projectile rapide, 20 dégâts | +6 (max 20) |
| Gel | 2 | onde autour de soi, 10 dégâts + gel 1,8 s | +2 (max 5) |
| Boule de feu | 3 | projectile lent, 30 dégâts + explosion | +1 (max 5) |

**Contrôles** : **WASD pour bouger, flèches pour tirer** dans leur direction (diagonales en combinant deux
flèches ; maintenir = tir continu, le Gel part une fois par appui) — pratique sans souris. Espace tire droit
devant, le clic vise la souris, 1-2-3 change de sort, R recharge. Touches repérées par leur position
physique : marche en QWERTZ suisse, QWERTY et AZERTY. Pendant le quiz : 1-6 pour répondre, Entrée pour
valider / continuer.

**Fluidité** : le navigateur simule lui-même le déplacement de son joueur (aucun délai ressenti) et le
serveur vérifie les positions (vitesse max, obstacles). Les autres joueurs sont interpolés, les projectiles
animés localement à 60 images/s ; le serveur reste seul juge des touches et des dégâts.

**Réglages prof** : durée (3/5/7/10 min) et affichage de la réponse (communs à tous les jeux), fréquence des
questions, aménagements (les mauvaises réponses donnent aussi quelques sorts, et un retour dans l'arène est
garanti après une question ; sans aménagements, il faut une bonne réponse, 3 essais max).

Tous les chiffres (dégâts, vitesses, durées) et la carte sont en haut de `modes/arena/server.js`.
`modes/arena/maps.js` contient des cartes à tuiles (pas encore utilisées).

Images de la carte : pack **Medieval RTS de Kenney** (www.kenney.nl), licence CC0, dans
`modes/arena/public/assets/medieval/`.

## Direction artistique

Thème **manuscrit enluminé**, revu en v0.14 **façon Kingdom Come: Deliverance** (`public/css/style.css`) :
**sobre pendant le jeu, parchemin pour lire.** Des feuillets de **vélin** sur un **mur de pierre** sombre, encre
brune, rubriques **vermillon**, **bleu lapis**, touches d'or, doubles filets rouges autour des feuillets. Titres en
écriture gothique (**UnifrakturMaguntia**), « Nota » en capitales romaines (**Cinzel**), texte en
**Alegreya** ; polices embarquées dans `public/fonts/`
(licence OFL, pas de Google Fonts). Boutons : des **bandeaux entre deux filets d'or** (principal : vermillon).

- **HUD en jeu** (FPS) : pas de cadres, texte crème avec ombre et filets fins ; compteurs en haut au centre sur un
  filet gradué (façon boussole), « Vigueur » en barre fine, « Élan » (dash) en losanges, arme en italique avec le
  nombre de munitions en grand, viseur point + quatre traits. Horloge de la partie sans cadre.
- **Fenêtre de questions** : le jeu reste derrière, flou et assombri ; seule la question est sur un feuillet, avec
  sans lettrine ; le temps est une **mèche qui se consume** (braise au bout) ; les réponses sont des
  **répliques**, comme des choix de dialogue (numéro, bandeau doré au survol, losange pour les questions à
  plusieurs réponses). Après la réponse : bonne réponse en vert, choix faux barré en rouge (« ton choix »,
  « la bonne réponse », « oubliée »), explication écrite sur le feuillet comme une glose (**Nota**), bouton
  « Continuer ».
- Les joueurs sont représentés par un écu à leur couleur. Icônes SVG maison (`sword`, `shield`, `castle`, `scroll`,
  `potion`, `camera`, `map`, `expand`…). Le fond de pierre (`public/img/pierre.webp`) vient du pack Quaternius (CC0).
- **Arène** (v0.15) : même HUD sans cadres que le FPS (sorts avec touche, charges et barre fine, le sort choisi
  entre deux filets d'or ; étourdis en haut à droite ; rappel des touches discret), dalles de pierre chaudes,
  blocs en pierre de taille, cercle de runes doré, bordure de pierre sombre avec filet d'or, mini-carte assortie.
- Maquettes de référence (validées le 3 déc. 2026) : canevas « Arcanes — overhaul graphique (maquettes) » sur
  claude.ai.

## Le jeu « FPS — place du village »

Combat de magie à la première personne, sur l'une des trois **cartes** (réglage « Carte » au lancement) : la
**place du village** (maisons à colombages, tours, caisses), **la citadelle**, plus verticale, ou **le gué des deux forts**,
en plein air. Choisi au lancement comme l'Arène (`modes/fps/`), avec un réglage **« Mode de jeu »** :

- **Contre des brigands** : chaque élève joue dans sa propre arène 3D contre des vagues de brigands ;
- **Chacun pour soi** (PvP) : tous les élèves dans la **même arène**, on s'étourdit entre joueurs.

Dans les deux cas, le serveur gère les questions, les munitions, le classement et le rapport :

- vague de questions → **munitions** (bonne réponse : +12 carreaux d'arbalète, +2 boules de feu ; avec
  aménagements, une mauvaise réponse donne quand même 5 carreaux) ;
- étourdi → 1 question pour revenir (1,5 s après) ; plus de munitions (ou `R`) → 2 questions ;
- classement : joueurs (ou brigands) étourdis, puis % de bonnes réponses.

**PvP** : 100 points d'énergie, arbalète 34 (tête 68), roquette jusqu'à 90 avec poussée, poing 40.
Le navigateur de chaque élève calcule son propre déplacement et annonce ses touches ; **le serveur
décide** (munitions, cadence de tir, distance, protection au retour, régénération
après 3 s). Après un étourdissement, l'élève réapparaît au point le plus éloigné des autres. Après chaque
retour dans l'arène, il est **protégé 4 s** (fini dès qu'il attaque) ; ouvrir les réglages pendant ce temps
le rend invisible. Souris libérée (Alt+Tab) : un clic dans le jeu suffit pour reprendre. Vue prof : **régie
façon e-sport** en 3D + classement en direct :

- **Caméra auto** (par défaut) : les plans s'enchaînent comme une retransmission — vue d'ensemble qui tourne
  autour de l'arène, puis un joueur suivi en **3e personne**, puis **à travers ses yeux** (1re personne)… La
  régie choisit le joueur le plus actif (tirs, étourdissements), change de joueur d'un plan à l'autre et coupe
  dès que le joueur suivi part répondre aux questions. Bandeau en bas à gauche : plan en cours, nom, énergie.
- **Suivre un joueur** : cliquer sur lui dans la vue 3D, sur la mini-carte ou sur son nom (en haut à gauche) ;
  boutons « 3e personne » / « 1re personne » ; « Caméra auto » rend la main à la régie. Tant qu'il répond aux
  questions, vue d'ensemble.
- **AWP sur la mini-carte** : à sa place (pastille à viseur), à côté du joueur qui la porte, ou secondes avant son retour ;
- **Carte** : la carte de l'arène vue du dessus en grand (joueurs, regard, énergie, tirs, explosions).

La régie est le jeu lui-même dans une iframe (`index.html?embed=1&mode=pvp&spectate=1`) : aucun joueur local,
pas de son, elle reçoit les mêmes positions que les élèves.
En mode robots, vue prof = grand classement en barres.

Le jeu tourne dans une iframe (`modes/fps/public/index.html?embed=1`, `&mode=pvp` en PvP) qui échange avec
la page élève.
Le prototype solo reste jouable sans questions sur `/proto/fps/` (mêmes fichiers).

- Déplacements inspirés d'Ultrakill : saut haut + **double saut**, **saut mural** (3 de suite), contrôle
  complet en l'air (gauche / droite en sautant), **dash** (Maj, 3 charges), **glissade** (C maintenu au sol)
  et **glissade-saut** qui garde toute la vitesse, **piqué** (C en l'air) avec onde de choc et rebond si on
  saute juste après
- **Coup de couteau** (clic droit ou F, quelle que soit l'arme tenue ; avec l'AWP le clic droit vise, donc F) : le
  karambit entaille un instant puis l'arme revient, étincelles et arrêt sur image à l'impact ; repousse les brigands et **renvoie leurs sorts**
  (parade : soin + arrêt sur image) ; étourdir un brigand au contact soigne un peu
- **Compteur de style** D → C → B → A → S (variété et prise de risque : en l'air, tête, poing, parade…)
- **AWP** (arme bonus, robots et PvP) : posé sur la plateforme centrale (ou en haut du beffroi), on le ramasse en passant
  dessus. **5 balles, un tir = étourdi**. Visée au **clic droit maintenu** (ou `V`) ; réglage « Visée à la lunette »
  dans le menu pour passer en bascule. Précise dès que la visée est à moitié levée (le quickscope marche),
  dispersée à la hanche. Vidé, il revient à sa place après 30 s ; après 5 s si le porteur est étourdi. En PvP le
  serveur décide de tout (`SNIPER` dans `server.js`). Sons faits maison ; si le modèle ne charge
  pas, un fusil dessiné par le code le remplace.
- **Karambit** (touche `4` ou molette) : clic = frapper, `F` = l'inspecter (il tourne autour
  de l'index), autant de fois qu'on veut. L'épée ne sert plus que de secours si le modèle ne charge pas. En PvP, les autres ne voient pas encore
  quelle arme on tient.
- **`Q` : dernière arme tenue**, comme sur CS (karambit et AWP compris ; si l'AWP est vide, celle d'avant). La molette
  fait défiler toutes les armes.
- **Danses et gestes** (touche `B`) : maintenir `B`, viser une case, relâcher ; ou appui bref puis clic / `1` à `8`.
  `Q` ou la molette change de page (12 danses, 4 gestes). On se voit en 3e personne, la souris tourne autour ; bouger,
  sauter ou cliquer arrête. Danser ne protège pas. Les autres joueurs et la régie du prof voient la danse, et on entend
  sa petite musique jusqu'à une vingtaine de mètres. Tout est dans `modes/fps/public/danses.js` : une danse = une fonction (`pose`) et
  une mélodie (`air`) ; en ajouter une demande aussi d'augmenter `EMOTES` dans `server.js`.
- **Cartes** (`modes/fps/public/maps.js`, lu par le serveur, le jeu et la mini-carte) : boîtes, points d'apparition,
  place de l'AWP. L'habillage est dans `medieval.js` (`dressLevel`). **La citadelle** : cour au sol, chemin de ronde et
  donjon à 4 m reliés par deux ponts, tours d'angle à 7 m, beffroi à 8 m avec l'AWP, et quatre grands **tambours** dans
  la cour qui propulsent en l'air. **Le gué des deux forts** : deux forts symétriques (rouge et bleu) de part et d'autre
  d'une rivière ; on passe par le pont, deux passerelles ou l'eau (on y court moins vite). AWP en haut de la tour du
  pont. `bases` = emplacements prévus pour de futurs drapeaux. Une carte peut avoir son ciel (`ciel`) et sa rivière
  (`water`). À l'entraînement libre, la carte se choisit dans le menu.
- Modèles Sketchfab allégés par `scripts/assets/prepare-armes-sketchfab.mjs` : AWP d'**Aronvctr**
  (**CC BY-NC-SA 4.0 : usage non commercial seulement**), karambit de **Quantek Studio** (CC BY 4.0). Crédits dans
  `modes/fps/public/assets/LICENSE-*.txt`.
- **Hitmarker et points** : croix qui claque avec un petit son, et points à côté du viseur (« +160 ») qui
  s'additionnent. Purement visuel : le classement reste au nombre d'étourdis.
- **Couronne** d'or au-dessus du premier du classement (PvP) ; le premier voit « Tu portes la couronne ».
- Armes : **arbalète** (tir instantané, tête = dégâts doublés ; dessinée par le code : la corde claque au tir et
  se retend pendant le rechargement, le carreau glisse sur le rail, les carreaux restent plantés 8 s dans les
  murs) et **bâton de feu** : une **grosse boule de
  feu** (cœur brillant, langues de feu, traînée de flammes et de fumée, lumière qui éclaire le décor) qui
  explose (flash, boules de feu, fumée, braises, onde de choc, trace noire au sol, souffle sonore) ; saut
  propulsé en tirant sous ses pieds. Tout est dessiné par le code, sans asset.
- Après chaque série de questions, un simple bandeau « clique (ou Entrée) pour reprendre » ; le menu complet
  (commandes, sensibilité) seulement au premier départ ou avec Échap
- Visée souris ou **clavier seul** (flèches pour viser, Entrée pour tirer)
- Réglages (Échap) avec valeurs affichées : sensibilité, vitesse de visée au clavier, champ de vision, qualité
- Three.js embarqué (`modes/fps/public/vendor`, licence MIT, + GLTFLoader / SkeletonUtils)
- **Assets** (`modes/fps/public/assets/`, tous en CC0, licences dans le dossier) : Quaternius *Medieval Village
  MegaKit* (décor) et *RPG Characters* (personnages animés, armes), Kenney *RPG Audio* et *Impact Sounds*
  (épée, impacts, cloche, pas). Textures réduites à 512 px en WebP : ~4,5 Mo en tout.
- Le décor est un **habillage** (`medieval.js`) posé sur les boîtes de collision de `game.js` : la jouabilité
  ne change pas, et si les modèles ne chargent pas, le jeu reste jouable avec les boîtes colorées.
  Décor fusionné en quelques maillages (peu d'appels de dessin) et matériaux sans reflets, pour les PC de l'école.
- Les autres joueurs (PvP) sont des personnages du pack (guerrier, magicien, voleur, rôdeur, clerc, moine)
  avec un anneau à leur couleur et leur pseudo au-dessus de la tête (caché par les murs : pas de vision à
  travers les obstacles ; visible partout dans la régie du prof) ; animations course / attaque / chute

Tous les chiffres de déplacement sont en haut de `modes/fps/public/game.js` (objet `P`).

## Les questions

- QCM à une ou plusieurs bonnes réponses (2 à 6 réponses). **Plusieurs bonnes réponses : l'élève n'a juste
  que s'il coche toutes les bonnes réponses et aucune autre.**
- Les réponses sont **mélangées** pour chaque élève, **sauf** si une réponse cite d'autres réponses
  (« les réponses 2 et 3 sont correctes », « toutes les réponses », « aucune des réponses »…) : l'ordre
  d'origine est alors gardé automatiquement. Case « Garder l'ordre des réponses » dans l'éditeur pour le
  forcer sur n'importe quelle question.
- **Explication** facultative par question : montrée à l'élève quand il se trompe (si « montrer la bonne
  réponse » est activé), et toujours dans le rapport du prof.
- **Anti-hasard** (réglage, activé par défaut) : une **mauvaise réponse donnée avant le temps de lecture de la
  question** (1,2 à 3 s selon sa longueur ; les propositions ne comptent pas : on peut trouver la réponse sans
  toutes les lire) ne rapporte **rien**. La 1re fois : simple avertissement, sans blocage. Ensuite, blocage de
  5 s avant la question suivante, puis 8, 11, 14 s si ça recommence ; une bonne réponse remet le compteur à
  zéro. Le message « Trop vite ! Prends le temps de lire la question » s'affiche avec un compte à rebours. Évite
  de cliquer au hasard pour
  les munitions. Colonne « Au hasard » dans les résultats du prof.
- À l'ouverture d'une série de questions, clics, chiffres et Entrée sont ignorés 0,9 s (clic réflexe en jouant).
- **Rapport par question** : chaque question se déplie — juste / faux / sans réponse, nombre de fois que
  chaque réponse a été choisie, élèves qui se sont trompés, explication.
- **Récap en diaporama** (bouton sur la page des résultats, `public/js/diaporama.js`) : une question par page, à
  projeter. D'abord la question et les réponses seules (la classe réfléchit), puis « Voir la réponse » :
  nombre d'élèves par réponse, bonne réponse en vert, explication (Nota), % de réussite. Clavier : Espace ou
  flèche droite = étape suivante, flèche gauche = précédente, `F` = plein écran, Échap = fermer.

### Musique (vue prof)

`public/js/musique.js` : la vue prof (projetée) joue une ambiance qui change toute seule. Réglage du volume et coupure du
son en bas à droite. Le navigateur bloque le son tant qu'on n'a pas cliqué sur la page : la musique démarre au premier clic.

- **Attente** (menus, salle d'attente) : « L'aube sur le village », « Exploration »
- **Partie** : « La charge du pont », « Victory Theme », « La foire aux tambours », « The Old Tower Inn », mélangées à chaque partie
- **Podium** : « Le triomphe », une fois, puis l'attente

« L'aube », « La charge », « La foire » et « Le triomphe » sont **originales** : la partition est dans
`scripts/musique/composer.py`, qui refabrique les mp3 (Python, numpy, scipy, ffmpeg ; sons FluidR3_GM, CC BY 3.0, à créditer).
Les autres sont en CC0 (RandomMind, OpenGameArt). Tout est dans `public/audio/musique/` (voir `LICENCES.txt`). Pour en
changer : modifier `SCENES` en haut de `musique.js`.

### Import / export

- **Excel / CSV** : bouton « Modèle Excel » dans « Mes quiz ». Colonnes : `Question`, `Réponse 1` à
  `Réponse 6`, `Bonnes réponses` (numéros séparés par des virgules, ex. `1,3`), `Explication`.
- Les fichiers **Wayground / Quizizz** (`Question Text`, `Option 1…`, `Correct Answer`, `Answer explanation`)
  s'importent tels quels ; les questions à réponse libre / sondage sont ignorées et signalées.
- **JSON** :

```json
{
  "title": "Excel — bases",
  "questions": [
    { "text": "Symbole d'une référence absolue ?", "choices": ["#", "$", "&"], "correct": [1],
      "explanation": "Le $ fige la ligne et/ou la colonne." },
    { "text": "Lesquelles sont des fonctions ?", "choices": ["SOMME", "MOYENNE", "CELLULE$"], "correct": [0, 1] }
  ]
}
```

`correct` contient les index (à partir de 0) des bonnes réponses.

## Structure

Trois couches indépendantes :

```
lib/accounts.js       0. LES COMPTES — profs, invitations, connexion (data/accounts.json)
lib/quizzes.js        1. LES QUIZ — stockage (data/quizzes.json), un propriétaire par quiz, utilisables par tous les jeux
lib/session.js        2. LE MOTEUR COMMUN — salle d'attente, joueurs, reconnexion, questions
                         (tirage sans répétition, mélange, correction, minuteur), statistiques,
                         résultats, podium, rapport par question
modes/<id>/           3. LES JEUX — un dossier par jeu, chargé automatiquement
  server.js              règles du jeu (hérite de Session)
  public/jeu.js          affichage élève + vue spectateur du prof
modes/arena/          l'Arène : server.js (règles), maps.js (cartes), public/physics.js (collisions partagées),
                      public/render.js (dessin, particules), public/jeu.js (contrôles, prédiction)
modes/fps/            le FPS : server.js (règles), public/maps.js (cartes), public/game.js (jeu 3D), public/medieval.js
                      (décor, personnages, sons), public/danses.js (danses), public/jeu.js (lien avec la partie, vue prof)
modes/_modele/        modèle commenté pour créer un nouveau jeu (ignoré tant qu'il commence par « _ »)

server.js             HTTP + API + Socket.io (générique)
lib/clientErrors.js   erreurs remontées par les navigateurs (data/erreurs-navigateur.json)
public/               pages communes : élève (index.html), prof (prof.html), fenêtre de questions (js/quiz.js),
                      rapport d'erreurs du navigateur (js/erreurs.js, chargé en premier partout),
                      icônes SVG maison (js/icons.js — pas d'emoji dans l'appli),
                      import/export Excel (js/import.js, vendor/xlsx.full.min.js = SheetJS, licence Apache 2.0)
test/                 unit.js (correction, import, cartes et danses du FPS) et simulation.js (partie complète) — npm test
docs/                 JOURNAL.md (journal de travail), ROADMAP.md (idées et prochaines étapes)
.github/workflows/    deploy.yml (déploiement SSH, lancement manuel seulement — la mise à jour passe par « Build »)
scripts/              remote-deploy.sh (ancien déploiement SSH, inutilisé) ; assets/build-fps-assets.mjs
                      (reconstruit les modèles / textures du FPS depuis les packs Quaternius)
```

## Ajouter un jeu

1. Copier `modes/_modele` en `modes/mon-jeu` et mettre `mon-jeu` comme identifiant dans `server.js`
   (`static id`) et `public/jeu.js` (`register('mon-jeu', …)`).
2. Redémarrer le serveur : le jeu apparaît dans « Lancer une partie », avec ses propres réglages.

Le modèle est un jeu minimal qui fonctionne tel quel (chaque bonne réponse rapporte des points). Un jeu
ne s'occupe que de ses règles ; il décide :

| Côté serveur (`server.js`) | Rôle |
|---|---|
| `static meta`, `settings`, `help`, `columns` | nom, réglages en plus, aide pour les élèves, colonnes de score |
| `onStart`, `onLateJoin`, `onRejoin` | qui reçoit des questions et quand (`this.startQuiz(p, n, raison)`) |
| `onAnswer(p, { correct })` | ce que rapporte une réponse (sorts, points, force…) |
| `onQuizDone(p)` | ce qui se passe après une série de questions |
| `onAction`, `update(now, dt)` | actions des élèves et boucle de jeu (30×/s) |
| `playerScore`, `compareRows` | scores affichés et classement du podium |

Côté navigateur, `jeu.js` fournit `createPlayer(ctx)` (écran élève) et `createSpectator(ctx)`
(vue projetée) ; la fenêtre de questions, l'horloge, la fin de partie et les résultats prof sont communs.
