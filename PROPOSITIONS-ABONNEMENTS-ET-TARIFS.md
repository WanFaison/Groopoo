# Abonnements et tarifs de Groopoo

**Proposition de lancement.** L’organisateur ou l’établissement paie. Les étudiants, coachs et jurys invités utilisent le projet sans frais individuels. L’outil gratuit sert à former des groupes, le Pass couvre un événement et la licence Établissement couvre les projets d’une organisation pendant 12 mois.

## Les trois offres

| Offre | Prix | Ce qui est inclus |
| --- | --- | --- |
| **Découverte** | **0 F CFA** | Sans compte. Jusqu’à 30 personnes et 2 répartitions. L’utilisateur peut séparer deux personnes, attribuer des rôles, tirer au sort un rapporteur et copier le résultat. |
| **Pass Projet** | **15 000 F CFA par projet**, en un seul paiement | 1 projet, jusqu’à 400 participants, pendant 60 jours. Import Excel, critères de répartition, rotation des groupes, coachs, salles, présences, notes, jurys, finalistes et exports. |
| **Établissement** | **250 000 F CFA pour 12 mois** | Projets illimités, jusqu’à 1 000 participants distincts, plusieurs sites, gestion des accès, accompagnement et facture au nom de l’établissement. Compter 200 F CFA par participant supplémentaire sur la période. |

Ces montants reprennent les prix indicatifs hors taxes de la [page Tarifs](front/src/app/core/pages/accueil-public/accueil-public.component.html#L197).

## Acheter le Pass Projet à 15 000 F CFA

1. Awa clique sur **Acheter le Pass Projet**, puis crée son compte Groopoo ou se connecte.
2. Elle voit le récapitulatif **1 projet · 60 jours · 15 000 F CFA** et choisit **Payer avec Wave**.
3. Elle ouvre le lien de paiement et valide sur son téléphone.
4. Dès que Groopoo reçoit la confirmation de Wave, le bouton **Créer mon projet** apparaît et les 60 jours commencent. Awa peut créer son projet le jour même ou revenir plus tard sur son compte. Les jours de préparation sont compris dans les 60 jours.

Si la confirmation tarde, Groopoo affiche **Paiement en cours de confirmation**. Si le paiement échoue, Awa peut réessayer depuis le même compte. À la fin du Pass, le projet passe en lecture seule et les résultats restent consultables et exportables. Si l’événement est reporté, Awa peut demander une prolongation.

## Activer le Pass automatiquement avec Wave

1. **Créer la commande.** Le serveur Symfony associe une commande en attente au compte d’Awa et demande à Wave une session de paiement de 15 000 XOF avec une référence unique. Angular ouvre le lien reçu. [Documentation Wave Checkout](https://docs.wave.com/checkout)
2. **Recevoir la confirmation.** Wave envoie un *webhook*, c’est-à-dire un message automatique à une adresse du serveur Groopoo. La confirmation peut arriver même si Awa a fermé la page. [Documentation Wave sur les webhooks](https://docs.wave.com/webhook)
3. **Activer un seul Pass.** Symfony vérifie la signature du message, le succès du paiement, le montant, la devise et la référence de commande. Il enregistre le paiement et active le Pass ensemble. Si Wave renvoie la confirmation, le Pass déjà activé est conservé. [Documentation Wave sur la signature et les événements](https://docs.wave.com/webhook)
4. **Autoriser la création du projet.** Angular lit l’état de la commande et affiche le bouton quand le Pass est actif. Symfony vérifie qu’il reste un droit de création et le consomme lorsque le projet est créé. Le retour de la page de paiement sert à afficher l’état de la commande.

Pour activer ce parcours, il faut un compte Wave Business avec accès à Checkout, une clé API configurée sur le serveur et l’adresse de confirmation enregistrée dans le portail Wave. La page publique mentionne aussi Orange Money et la carte. Ces moyens pourront être ajoutés au parcours de paiement. [Configuration Wave Checkout](https://docs.wave.com/checkout) · [Configuration des notifications Wave](https://docs.wave.com/webhook)

## Souscrire et renouveler la licence Établissement

1. Le responsable demande un devis. Groopoo confirme le nombre de participants, les sites couverts, le prix total et la date de début.
2. Après paiement, Groopoo active la licence pour 12 mois. Le responsable invite son équipe et crée ses projets.
3. Groopoo envoie un rappel 30 jours avant l’échéance et propose un devis de renouvellement. Le renouvellement se fait par un nouveau paiement. À l’échéance, les projets passent en lecture seule avec leurs exports disponibles. Les modifications et les nouvelles créations reprennent après renouvellement.

Chaque personne compte une fois par période, même si elle participe à plusieurs projets. Trois projets réunissant les mêmes 300 étudiants utilisent 300 places. Avec 1 200 participants distincts, le calcul proposé donne **290 000 F CFA hors taxes pour 12 mois**.

## Choisir le lancement et tester les prix

Groopoo dispose déjà d’un formulaire de demande de devis relié au Monitoring. L’écran d’inscription du Pass annonce encore un parcours à venir. [Demandes de devis dans le Monitoring](front/src/app/core/pages/monitoring/monitoring.component.html#L99) · [Écran d’inscription](front/src/app/core/pages/inscription/inscription.component.ts#L4)

- **Pour les premières ventes**, traiter les devis existants et activer les licences après vérification du paiement. Pour le Pass, une première version peut s’appuyer sur un lien de paiement et une activation manuelle. L’activation automatique peut aussi être intégrée dès le lancement si l’accès Wave Business est disponible.
- **Pour les petites écoles**, garder les tarifs de départ et voir si elles valorisent l’espace partagé disponible toute l’année. Quatre projets compatibles avec le Pass coûtent 60 000 F CFA. Il faut 17 Pass pour dépasser 250 000 F CFA. Si plusieurs petites écoles souhaitent une licence annuelle et citent le prix comme frein, tester une formule Établissement avec un quota plus petit.
