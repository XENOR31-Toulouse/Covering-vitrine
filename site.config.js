// Tout ce qui change entre le prototype et le site définitif, à un seul endroit.
// Après une modification : relancer la compilation (npm run build).
export default {
  // Adresse publique du site, sans barre finale : à changer le jour où le nom de domaine est branché.
  url: "https://covering-vitrine.axel-ibanez31000.workers.dev",

  // false : les moteurs de recherche n'indexent pas le site (prototype, textes entre crochets).
  // À passer à true pour la mise en ligne définitive.
  indexable: false,

  // false : démo sur un hébergeur sans PHP (Cloudflare). Le formulaire de devis affiche sa confirmation
  // mais n'envoie rien. À passer à true sur un hébergeur PHP (OVH…) : public/envoi-devis.php envoie alors l'e-mail.
  envoiFormulaire: false,

  nom: "Frenchy Cover",

  // Coordonnées : laissées vides tant qu'elles ne sont pas connues. Elles alimentent la fiche
  // d'entreprise lue par Google, et le bouton « Appeler » de la barre du bas sur téléphone.
  telephone: "", // ex. "06 12 34 56 78"
  email: "",
  adresse: { rue: "", codePostal: "", ville: "" },
  horaires: [], // ex. ["Mo-Fr 09:00-18:00", "Sa 09:00-12:00"]
  reseaux: [], // adresses complètes : Instagram, TikTok, fiche Google…
};
