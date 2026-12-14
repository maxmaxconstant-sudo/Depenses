# Dépenses

Appli (PWA) pour labelliser mes dépenses Trade Republic et BoursoBank au jour le jour.
Lien : https://maxmaxconstant-sudo.github.io/Depenses/ — réservée au propriétaire (compte Google).

## Fonctionnement
- **Chaque nuit à 23h55**, la synchro (dépôt privé `depenses-synchro`) ajoute les nouvelles
  opérations dans Firestore, à l'état « à trier ».
- **À trier** : chaque opération arrive avec une suggestion. On la valide d'un clic, ou on
  choisit une autre catégorie. Les suggestions viennent de :
  1. les **prévisions** (« ce week-end chez les parents » → péage) ;
  2. les **règles** reprises du dashboard ;
  3. le **même commerçant** déjà labellisé ;
  4. le **même montant** déjà vu (utile pour Trade Republic, qui ne donne pas le commerçant).
- **Importer le relevé Trade Republic** (menu ⋯ ou bandeau) : dans l'appli Trade Republic,
  Profil → Relevés de compte → Export des transactions → enregistrer le CSV, puis l'importer ici.
  L'appli retrouve chaque paiement (même montant, même date à 2 jours près) et ajoute
  le nom du commerçant. Rappel automatique si le dernier import date de plus de 7 jours.
- **Dashboard** (reprend tout l'ancien tableau de bord des finances) :
  - *Mois* : total du mois, comparaison avec les 6 mois précédents, 12 derniers mois, détail par catégorie ;
  - *Ensemble* : revenus, charges, autres dépenses (tuiles cliquables → détail, colonnes par mois, opérations),
    investissements (→ placements : portefeuille, plus-values, revenus, patrimoine), courbes, année par année, simulation ;
  - *Catégories* : où part l'argent, sous-catégories, commerçants, recherche (y compris articles Amazon) ;
  - *Achats* : commandes Amazon (étiquettes modifiables) et tickets de courses (recherche d'un produit).
  Ces compléments viennent de `dep_config/annexe_*` (voir `depenses-synchro/outils/exporter_annexes.py`).

## Données (Firestore, propriétaire uniquement)
| Emplacement | Contenu |
|---|---|
| `dep_mois/{AAAA-MM}` | `{ ops: { id: opération } }` — un document par mois |
| `dep_config/regles` | règles de labellisation (`{m, n, c, s, ok}`) |
| `dep_config/categories` | catégories (`{n, c, s}`) |
| `dep_config/etat` | début de synchro, dernière synchro, erreurs, fin des accès bancaires, dernier import CSV |
| `dep_previsions/{id}` | prévisions (`libelle, du, au, montant, n, c, s`) |

Aucune donnée personnelle dans ce dépôt public : règles, catégories et opérations sont dans Firestore.

## Tester en local
Ouvrir `http://localhost:5175/?demo` (serveur « depenses » de `.claude/launch.json`) : données fictives, rien n'est envoyé.

## Mettre à jour
Augmenter `VERSION` dans `sw.js` et les `?v=` dans `index.html`, puis pousser sur GitHub.
