# Roadmap & idées — Arcanes

Tout ce qu'on veut faire ou qui nous passe par la tête. On coche au fur et à mesure ; les idées
non triées vont dans « Boîte à idées ».

Légende : **[fait]** réalisé (avec le numéro de session) · **[idée]** à creuser · case vide = à faire

---

## TODO ultime — Arcanes en jeu PC (demande du 23 déc. 2026)

**En attente** : Tirtho y reviendra quand le moment sera venu (28 déc. 2026). Ne pas commencer ni relancer d'ici là ;
à la reprise, poser d'abord les questions ci-dessous.

**But de Tirtho** : un client à installer (ou une publication Steam), éventuellement un portage Unity, pour se séparer
de la version web et de son hébergement. Connexion au serveur **obligatoire** pour jouer, et **c'est lui qui ouvre et
ferme** : le jeu n'est jouable que pendant ses périodes de cours.

- [ ] **Étape 1 — Ouvrir / fermer les serveurs** (faisable dès la version web, resservira au client PC) :
  - interrupteur « Serveurs ouverts / fermés » pour l'administrateur, message « Les serveurs sont fermés » côté élève
  - horaires de cours (jours et heures), avec ouverture et fermeture à la main par-dessus
  - contrôle **côté serveur** : pas de partie créée ni rejointe quand c'est fermé ; fermer ne coupe pas net une partie en cours
  - [ ] trou actuel : l'entraînement libre `/modes/fps/index.html` (et `/proto/fps`) se joue **sans compte ni partie, à toute heure**
- [ ] **Étape 2 — Client PC installable** : le jeu actuel emballé (Electron ou Tauri), connecté au serveur, qui refuse de
      démarrer si les serveurs sont fermés ou si la version est trop vieille. Presque tout le code est réutilisé
- [ ] **Étape 3 — Portage Unity** (gros chantier) : client à refaire en C# (FPS, puis Arène, questions, HUD, régie) ;
      le serveur Node peut rester le même au début, ce qui permet d'avancer mode par mode
- [ ] **Étape 4 — Steam** : 100 $ par jeu, plusieurs semaines de délai la première fois
- **Questions à poser à Tirtho à la reprise** :
  1. Qui ouvre les serveurs : lui seul, ou aussi les collègues invités pour leurs propres cours ?
  2. Ouverture à la main, selon un horaire de cours, ou les deux ?
  3. Où tourne le serveur : Infomaniak, ou son PC sur le réseau de l'école ?
  4. Peut-on installer un programme sur les PC de l'école, et sous quel système ?
  5. Steam pour qui : ses élèves, ou le public ? Gratuit ou payant ?
  6. Client installable d'abord (code actuel emballé), ou directement Unity ?
  7. La version web disparaît-elle, ou reste-t-elle en secours ?
- **À vérifier avant** :
  - il faudra toujours un serveur quelque part : Infomaniak, ou le PC de Tirtho sur le réseau de l'école (à tester : pare-feu, Wi-Fi)
  - droits d'installation sur les PC de l'école ; Steam y est-il autorisé, et faut-il un compte Steam par élève ?
  - licences : l'**AWP est en CC BY-NC-SA** (non commercial) → la remplacer avant toute vente ; karambit CC BY (crédit à afficher)

---

## Prochaines étapes

**Ordre de priorité fixé par Tirtho le 3 déc. 2026 :**

1. [ ] **Erreur « got '<' »** sur la vue élève du FPS (voir plus bas) — session 13 : rapport d'erreurs automatique
   en place (page Comptes) ; reste à lire ce qu'il remonte en classe et corriger la cause
2. [x] **[fait]** (session 13) **Mode spectateur du FPS façon e-sport** (vue prof) :
   - mode **automatique** : caméra qui tourne en rond autour de l'arène, comme dans les compétitions e-sport,
     et qui de temps en temps suit un joueur, en **3e personne** ou en **1re personne**
   - **cliquer sur un joueur** (carte ou classement) pour voir son aperçu / le suivre, retour au mode auto
3. [x] **[fait]** (session 13, maquettes validées le 3 déc., références : **Kingdom Come: Deliverance 1 et 2** ;
   « tout peut passer dans cette DA ») **Overhaul graphique** + **récap de quiz en diaporama** + **questions plus sobres et lisibles** (à faire ensemble)
4. [x] **[fait]** (session 13) **Armes du FPS** : **arbalète** pour le tir instantané et **bâton** pour la boule de feu,
   à la place des deux bâtons (priorité avancée par Tirtho le 3 déc.)
5. [ ] **Musique, sons et bruitages** (demande du 3 déc.) — session 15 : **quatre musiques originales** (attente, deux pour
   la partie, fanfare du podium), à écouter et valider par Tirtho — session 13 : **musique de la vue prof** faite (CC0
   RandomMind : Exploration pour l'attente, Victory + The Old Tower Inn pendant la partie ; volume et coupure en
   bas à droite, comme sur Kahoot). Reste : bruitages de l'Arène, sons des questions, musique côté élève ? : musique d'ambiance (lobby, partie, podium), vrais
   sons pour les armes, les questions (bonne / mauvaise réponse), l'interface ; dans le thème médiéval
6. [ ] Performances du FPS sur les PC de l'école : pas urgent (ça tournait bien en classe, PC proches du sien) ;
   plus tard, réglage de qualité + images/s des élèves visibles côté prof

- [x] **[fait]** Code de la partie illisible dans la salle d'attente (rouge sur le mur) → cartouche de vélin (session 13)

- [x] **[fait]** (session 13) **Arène dans la nouvelle DA** (canvas, HUD, mini-carte, vue prof)
- [ ] Overhaul : menu du FPS (feuillet « La place du village »), salle d'attente élève, éditeur de quiz à revoir
  dans le même esprit si besoin

- [x] **[fait]** (session 13) Anti-hasard trop sévère (« on peut répondre sans lire les 4 réponses si on la trouve
  direct ») : temps de lecture calculé sur la question seule (1,2 à 3 s au lieu de 2,5 à 6 s), 1re fois = simple
  avertissement

- [ ] **[idée]** (3 déc.) **Easter egg** : arme secrète tout en haut d'une tour du FPS, clin d'œil aux snipers de
  MW2 (quickscope, 360 no-scope). Modèle et sons à faire nous-mêmes (pas ceux du jeu : propriété d'Activision)
- [ ] **Suggestions du 23 déc.** (FPS) :
  - [x] **[fait]** (session 14) **Fusil de précision au milieu de la carte** : AWP, un tir = étourdi,
        5 balles, quickscope ; visée maintenue ou à bascule (**à tester en classe pour choisir**)
  - [x] **[fait]** (session 14) **Hitmarker + points** qui s'affichent au viseur
  - [x] **[fait]** (session 14) **Autre carte, plus verticale** : « La citadelle », quatre étages, réglage « Carte » au
        lancement. **À tester en classe** : taille avec 20 élèves, avantage de l'AWP en haut du beffroi
  - [x] **[fait]** (session 14) **Emotes** : roue façon Fortnite (touche `B`), 12 danses et 4 gestes originaux, avec
        petites musiques maison. **À vérifier en classe** : le son des danses, à plusieurs dans la même salle
  - [x] **[fait]** (session 14) **`Q` = dernière arme tenue** comme sur CS:GO, couteau compris
  - [x] **[fait]** (session 14) **Clic droit = coup de couteau** (karambit) à la place de l'épée
  - [x] **[fait]** (session 14) **Inspection du karambit relançable** autant qu'on veut
  - [x] **[fait]** (session 14) **AWP visible sur la mini-carte du prof** (à sa place, porteur, temps avant retour)
  - [x] **[fait]** (session 15) **3e carte, « Le gué des deux forts »** : rivière, pont, passerelles, deux forts symétriques.
        **À tester en classe** : taille, vitesse dans l'eau
  - [ ] **[idée]** D'autres cartes FPS (une fonction dans `modes/fps/public/maps.js` + un habillage)
  - [ ] **[idée]** Réglage prof pour couper les danses ou leur musique si ça dissipe trop la classe
  - [x] **[fait]** (session 14) **Couronne au-dessus du premier** du classement pendant la partie
  - [ ] **Mode CTF** (capture du drapeau) avec une carte spécifique → la carte est prête (« Le gué des deux forts », `bases`),
        reste les équipes et les règles
  - [ ] Montrer l'arme tenue (AWP, karambit) dans la main des autres joueurs en PvP
  - [x] **[fait]** (session 14, touche 4, `F` pour inspecter) **Couteau en main** comme sur CS, avec des animations d'inspection (façon karambit : tourner, lancer)

- [ ] **Écran d'édition des questions à revoir** (4 déc.) : « pas très ergonomique et difficilement lisible »
- [x] **[fait]** (session 13) « Précision » dans les résultats renommée « bonnes réponses » : c'était le % de
  bonnes réponses aux questions, pas la précision de tir (prêtait à confusion)

- [x] **[fait]** (session 13, demande du 4 déc.) Le quiz général pour tout le monde arrête le temps de partie
  (et le compteur « Prochain quiz ») jusqu'à ce que tous aient fini

- [ ] **Vérifier le slide cancel** du FPS (4 déc.) : glissade (C) puis saut = on garde la vitesse de la glissade
  (déjà codé : « slide-jump »), à tester en vrai : enchaînement, timing, vitesse conservée, glissade relancée
  à l'atterrissage

Jugé **pas hyper utile** pour l'instant (3 déc.) : PvP par équipes, mode coop, choix du personnage.

- [ ] **Overhaul graphique (demande de Tirtho, 17 nov.)** : ça fait encore « jeu cheap », surtout le **HUD** et la
      **fenêtre de questions**. Objectif : un rendu digne d'un **jeu à gros budget** — animations soignées,
      propre mais sobre, détaillé mais simple, qui **ne fasse pas « IA »** et reste dans le thème médiéval.
      Pistes : vrais éléments d'interface dessinés (cadres, parchemins, métal, bois), transitions et micro-
      animations (apparition des questions, révélation de la bonne réponse, gain de munitions qui « vole » vers
      le HUD), typographie et hiérarchie revues, HUD repensé (énergie, armes, minuteur, classement), cohérence
      Arène / FPS / pages prof. À préparer avec des références (captures de jeux aimés) et des maquettes
      validées avant de coder — **[fait en grande partie]** (session 13 : HUD du FPS, fenêtre de questions, pages,
      boutons, podium, diaporama ; reste l'Arène et les micro-animations de gain de munitions)
- [ ] **To-do du 15 nov. (Tirtho)** — détaillé dans les rubriques ci-dessous :
      page de présentation, comptes profs (multi-tenant), dégel en martelant une touche, DA commune Arène / FPS,
      questions plus sobres, récap de quiz en diaporama
- [x] **[fait]** **Assets et nouvelle direction artistique** médiévale : FPS (village, personnages, armes, sons) +
      pages élève / prof (couleurs, polices, icônes) (session 8)
- [ ] Vérifier les performances du FPS médiéval sur les PC de l'école
- [x] **[fait]** DA « manuscrit enluminé » : vélin sur pierre, gothique, lettrines, bannières héraldiques, polices embarquées (session 9)
- [ ] Comprendre l'erreur « got '<' » vue en ligne sur la vue élève du FPS (session 9 : contournée, cause inconnue ;
      session 13 : rapport automatique des erreurs des navigateurs, à consulter sur la page Comptes)
- [ ] **Retours test du 12 nov. (Tirtho)** :
  - [x] **[fait]** (session 11 : fichiers renommés `jeu.js` + message clair) **Brave (navigation privée)** : « Impossible de charger /modes/fps/client.js » au moment de rejoindre
        (Firefox OK). Piste : les boucliers / listes anti-pub de Brave bloquent l'URL → renommer le fichier
        (ex. `jeu.js`) ou le servir autrement, et afficher un message clair « désactive les boucliers »
  - [x] **[fait]** (session 11 : bandeau « clique pour reprendre ») **Après chaque série de questions**, le menu des commandes / réglages du FPS revient au premier plan :
        le remplacer par le petit bandeau « clique pour reprendre » (le menu complet seulement au premier départ)
  - [x] **[fait]** (session 11 : élan, taille, arc lumineux, impact) **Épée au corps à corps** pas terrible (visuel et sensation du coup) : à retravailler
  - [x] **[fait]** (session 11 : boule de feu dessinée par le code, à changer si besoin) **Bâton de feu** : c'était un lance-roquettes → il faut une **grosse boule de feu** bien visible
        (taille, flammes, traînée, explosion plus forte)
  - [ ] **[idée]** Remettre de « vraies » armes plus tard (pack Kenney *Blaster Kit* ?), « ça peut être drôle » —
        par exemple un réglage de thème d'armes au lancement
- [ ] Arène 2D dans le thème médiéval (fond, sorts, personnages vus du dessus)
- [ ] **[idée]** Choix de son personnage (classe) par l'élève avant la partie
- [x] **[fait]** Arbalète (session 13)
- [ ] **[idée]** Autres armes : autres bâtons ; le pack Kenney *Blaster Kit* (science-fiction) reste de côté
- [x] **[fait]** Mise à jour par « Build » + « Run » (la construction récupère le code sur GitHub) (session 4)
- [ ] **[idée]** Retenter un vrai déploiement automatique plus tard (API Infomaniak, ou demander au support pourquoi le SSH depuis GitHub est refusé)
- [ ] Tester l'Arène en vraie classe (réseau de l'école, 20+ élèves) et régler l'équilibrage
      (dégâts, munitions, rythme des vagues)
- [ ] **Cartes médiévales à retravailler** : premiers essais avec le pack Kenney (« Cour du château », « Village ») dans `maps.js`,
      refusés pour l'instant — il faut garder une **délimitation claire de l'arène** comme sur la carte d'origine
- [ ] **Sons** : lancer de sort, impact, stun, bonne / mauvaise réponse (avec bouton couper le son)

## Nouveaux jeux

- [ ] **[idée]** **FPS rapide** façon Quake / Doom / Ultrakill, très basique et fluide dans le navigateur
      (Three.js, 3D low-poly). **Décision : les deux modes, PvP et coop**, sur un moteur commun :
  - un seul jeu « FPS » avec un réglage « Mode : chacun pour soi / coopératif » au lancement
  - PvP (deathmatch) : questions → munitions / armes, étourdi → question pour revenir
  - coop : toute la classe contre des vagues de monstres, bonnes réponses → bonus pour l'équipe
  - orbes de questions sur la carte (armes, vitesse) dans les deux modes
  - visée souris + mode clavier seul (les flèches tournent la caméra) pour les élèves sans souris
  - [x] **[fait]** prototype solo `/proto/fps/` (session 4) — à tester sur les PC de l'école
  - [x] **[fait]** double saut, saut mural, glissade + glissade-saut, coup de poing + parade, compteur de style (session 4)
  - [x] **[fait]** double saut qui propulsait trop vers l'avant : corrigé (session 5)
  - [x] **[fait]** première version jouable en partie avec questions : chacun contre des robots (session 5)
  - [x] **[fait]** Assets : thème médiéval, packs Quaternius (village, personnages RPG) + sons Kenney (session 8)
  - [ ] **[idée]** plus d'idées Ultrakill : pièce à lancer et à toucher pour un tir rebond, grappin,
        arène qui change, armes alternatives (tir secondaire)
  - [x] **[fait]** PvP « chacun pour soi » dans la même arène, réglage « Mode de jeu » au lancement,
        serveur juge des dégâts, carte vue du dessus pour le prof (session 6)
  - [x] **[fait]** Premier test du PvP en classe (10 nov. 2026) — retours à corriger :
    - [x] **[fait]** **Spawnkill** (session 7 : 4 s de protection après chaque retour, finie dès qu'on attaque) : les élèves se font étourdir juste après la réapparition (invulnérabilité trop
          courte ? apparition en vue des autres ? protéger tant qu'on n'a pas bougé / tiré)
    - [x] **[fait]** **Délai après un étourdissement** (session 7 : question 1,5 s après, réponses bloquées 0,9 s) avant la question : ils cliquent par réflexe sur une réponse
          (bloquer les clics 1-2 s, ou afficher « Étourdi par X » avant d'ouvrir la question)
    - [x] **[fait]** **Temps pour régler la sensibilité** (session 7 : réglages ouverts pendant la protection = invisible, 30 s max) : pouvoir ouvrir les réglages sans se faire tirer dessus
          (réglages avant le départ, ou invulnérable / caché tant que le menu est ouvert)
    - [x] **[fait]** **Alt+Tab** (session 7 : petit bandeau « clique pour reprendre », le jeu continue) : au retour, le menu des réglages réapparaît (la souris est libérée) — reprendre
          directement d'un clic dans le jeu
    - [x] **[fait]** **Sortie de la carte avec des sauts muraux** (session 7 : murs invisibles jusqu'au ciel + limite de position) : murs d'enceinte trop bas ou collision ratée ;
          plafond invisible + le serveur ramène dans l'arène
  - [ ] Coop : toute la classe contre des vagues de robots dans la même arène
  - [x] **[fait]** Pseudos des autres joueurs cachés par les murs et obstacles (plus de vision à travers les murs) ; la régie du prof les voit partout (session 13)
  - [x] **[fait]** Spectateur PvP : régie e-sport, cliquer un joueur pour le suivre en 3e / 1re personne (session 13)
  - [ ] **[idée]** Régie : ralenti / « replay » du dernier étourdissement, plan sur le leader du classement
  - [ ] **[idée]** PvP par équipes (deux couleurs) et carte plus grande selon le nombre de joueurs
  - style cartoon sans gore (robots, slime, étourdissement)
- [ ] **[idée]** Tir à la corde par équipes (classe contre classe ou deux moitiés de classe)
- [ ] **[idée]** Course : chaque bonne réponse fait avancer
- [ ] **[idée]** Jeu sur un seul écran projeté (pour les salles sans PC élèves)

## Arène

- [ ] **Gelé : marteler une touche pour se dégeler** — la touche à presser est affichée (style touche de
      clavier) avec une barre de progression tout autour qui se remplit à chaque appui
- [ ] **Unifier la DA de l'Arène avec le FPS** (même thème médiéval : fond, sorts, personnages, interface)
- [x] **[fait]** Prédiction du joueur local, interpolation, projectiles fluides (session 4)
- [x] **[fait]** Particules, ondes de choc, chiffres de dégâts, caméra qui suit, mini-carte (session 4)
- [ ] **Carte plus grande, ou qui s'agrandit selon le nombre de joueurs** (évite l'entassement à 25)
- [ ] **Spectateur qui suit un joueur** : le prof clique sur un élève dans le classement en direct et la
      caméra le suit (retour à la vue d'ensemble d'un clic)
- [ ] Choix de la carte par le prof au lancement (château / village prêts) + autres cartes (hiver, désert avec les tuiles du pack)
- [ ] **[idée]** Personnages : utiliser les petits soldats du pack Kenney (4 couleurs) à la place des mages ?
- [x] **[fait]** Plus aucun emoji dans l'appli : icônes SVG maison (session 4)
- [ ] **[idée]** Cartes créées par les élèves (comme WayArena) avec leur nom en filigrane
- [x] **[fait]** WASD pour bouger, flèches pour tirer (session 5)
- [ ] Plus de sorts débloqués selon les réglages (bouclier, téléportation, soin…)
- [ ] Avatars / couleurs choisis par l'élève
- [ ] Mode équipes

## Questions & quiz

- [x] **[fait]** **Anti-hasard** : mauvaise réponse plus rapide que le temps de lecture → blocage 5 à 14 s, colonne « Au hasard » pour le prof (session 11)
- [ ] **Fenêtre de questions jolie, agréable et sobre** : retravailler police et couleurs pour la lecture
      (la DA « manuscrit » peut rester autour, mais les questions doivent rester simples à lire)
- [x] **[fait]** Explication par question (session 4)
- [x] **[fait]** Import Excel / CSV compatible Wayground + modèle téléchargeable (session 4)
- [x] **[fait]** Règle stricte pour les questions à plusieurs bonnes réponses (session 4)
- [ ] Images dans les questions (lien ou envoi de fichier)
- [x] **[fait]** Ordre des réponses gardé pour les questions du type « les réponses 2 et 3 » (auto + case dans l'éditeur) (session 5)
- [ ] Temps par question réglable (par quiz ou par question) — la colonne « Time in seconds » de Wayground est déjà dans les fichiers
- [ ] Autres types : vrai/faux, réponse à taper (texte court), remise en ordre
- [ ] Dossiers / étiquettes pour ranger les quiz (par module : Excel, MCD, Java…)
- [ ] **[idée]** Génération de questions à partir d'un cours (IA)

## Résultats & suivi

- [x] **[fait]** (session 13) **Récap de quiz amélioré** : option **diaporama question par question** (une question à l'écran, puis
      ses résultats : répartition des réponses, bonne réponse, explication), à projeter en classe
- [x] **[fait]** Rapport par question dépliable : juste / faux, réponses choisies, élèves en erreur, explication (session 4)
- [ ] Historique des parties (retrouver un rapport d'une ancienne session)
- [ ] Suivi par élève sur plusieurs parties (progression)
- [ ] **[idée]** Projeter la correction d'une question à la classe depuis le rapport

## Technique

- [x] **[fait]** **Multi-tenant** : comptes profs sur invitation, quiz et parties séparés, mot de passe
      provisoire par l'admin, page « Comptes et invitations » (session 10)
- [ ] **[idée]** Partage de quiz entre profs (bibliothèque commune) — écarté pour l'instant (session 10)
- [ ] **[idée]** Mot de passe oublié par e-mail (SMTP Infomaniak) — écarté pour l'instant (session 10)
- [x] **[fait]** Dépôt GitHub (session 4) — déploiement auto par SSH abandonné, mise à jour via « Build »
- [ ] Sauvegarde automatique de `data/quizzes.json` (copie datée, ou export vers GitHub)
- [ ] Tester la charge (30 élèves) et la consommation réseau à l'école

## Boîte à idées

- [ ] **Page de présentation du jeu** (accueil public : ce qu'est Arcanes, les modes, captures, comment
      lancer une partie)
- [ ] **[idée]** Classe virtuelle : retrouver les mêmes pseudos d'une partie à l'autre
- [ ] **[idée]** Récompenses cosmétiques gagnées avec les bonnes réponses (chapeaux, couleurs de sorts)
