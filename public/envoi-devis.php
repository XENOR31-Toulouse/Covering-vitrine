<?php
/**
 * Frenchy Cover : réception des demandes de devis.
 *
 * Reçoit le formulaire (page d'accueil et page contact) et l'envoie par e-mail,
 * photos en pièces jointes. Rien n'est conservé sur le serveur.
 *
 * À la mise en ligne :
 *   1. remplir DESTINATAIRE et EXPEDITEUR ci-dessous ;
 *   2. vérifier chez l'hébergeur que PHP 7.4 ou plus et la fonction mail() sont actifs ;
 *   3. vérifier la taille d'envoi autorisée (upload_max_filesize, post_max_size : 20 Mo au moins).
 *
 * En local, le serveur de dev (vite.config.js) répond à la place de ce fichier.
 */

// ---------- Réglages ----------
const DESTINATAIRE = '[e-mail qui reçoit les demandes]';
// Adresse du domaine du site (ex. site@frenchycover.fr) : sinon les e-mails partent en indésirables.
const EXPEDITEUR = '[adresse e-mail du domaine du site]';
const NOM_SITE = 'Frenchy Cover';
const PHOTOS_MAX = 5;
const PHOTO_MAX_OCTETS = 8 * 1024 * 1024;
const TOTAL_MAX_OCTETS = 20 * 1024 * 1024;
const PRESTATIONS = [
    'covering' => 'Covering',
    'film-de-protection' => 'Film de protection',
    'vitres-teintees' => 'Vitres teintées',
    'esthetique' => 'Esthétique',
];

date_default_timezone_set('Europe/Paris');
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

function repondre(int $code, array $donnees): void
{
    http_response_code($code);
    echo json_encode($donnees, JSON_UNESCAPED_UNICODE);
    exit;
}

function refuser(int $code, string $message): void
{
    repondre($code, ['ok' => false, 'erreur' => $message]);
}

// Champ texte nettoyé et coupé à $max caractères
function champ(string $cle, int $max): string
{
    $v = $_POST[$cle] ?? '';
    if (!is_string($v)) return '';
    $v = trim(str_replace("\0", '', $v));
    return function_exists('mb_substr') ? mb_substr($v, 0, $max, 'UTF-8') : substr($v, 0, $max);
}

// Une seule ligne : rien qui puisse ajouter un en-tête à l'e-mail
function uneLigne(string $v): string
{
    return trim(preg_replace('/[\r\n\t]+/', ' ', $v));
}

function enTeteEncode(string $v): string
{
    return '=?UTF-8?B?' . base64_encode($v) . '?=';
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    refuser(405, 'Méthode non autorisée.');
}
if (strpos(DESTINATAIRE, '[') !== false || strpos(EXPEDITEUR, '[') !== false) {
    refuser(500, 'Le formulaire n’est pas encore configuré.');
}

// Envoi plus lourd que ce que PHP accepte : $_POST arrive vide
if (empty($_POST) && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
    refuser(413, 'Les photos sont trop lourdes. Envoyez-en moins, ou des versions plus légères.');
}

// Pièges à robots : champ caché rempli, ou formulaire envoyé moins de 3 secondes après l'ouverture de la page.
// On répond « envoyé » pour ne rien leur apprendre.
if (champ('site_web', 200) !== '' || (int) champ('t', 12) < 3000) {
    repondre(200, ['ok' => true]);
}

// ---------- Champs ----------
$nom = uneLigne(champ('nom', 100));
$telephone = uneLigne(champ('telephone', 30));
$email = uneLigne(champ('email', 150));
$annee = uneLigne(champ('annee', 4));
$vehicule = uneLigne(champ('vehicule', 150));
$projet = champ('projet', 3000);
$page = uneLigne(champ('page', 100));

$manque = [];
if ($nom === '') $manque[] = 'votre nom';
if (!preg_match('/^[0-9+().\s-]{6,30}$/', $telephone)) $manque[] = 'un numéro de téléphone valide';
if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) $manque[] = 'une adresse e-mail valide';
if ($annee !== '' && !preg_match('/^(19|20)\d{2}$/', $annee)) $manque[] = 'l’année sur quatre chiffres';
if ($manque) refuser(422, 'Indiquez ' . implode(', ', $manque) . '.');

// Prestations : cases à cocher (page contact) ou liste déroulante (accueil), limitées aux valeurs connues
$choix = $_POST['prestations'] ?? ($_POST['prestation'] ?? []);
$choix = array_filter((array) $choix, 'is_string');
$prestations = array_values(array_intersect_key(PRESTATIONS, array_flip($choix)));

// ---------- Photos ----------
$pieces = [];
if (isset($_FILES['photos']) && is_array($_FILES['photos']['name'])) {
    $f = $_FILES['photos'];
    $total = 0;
    foreach (array_keys($f['name']) as $i) {
        $erreur = $f['error'][$i];
        if ($erreur === UPLOAD_ERR_NO_FILE) continue;
        if ($erreur === UPLOAD_ERR_INI_SIZE || $erreur === UPLOAD_ERR_FORM_SIZE) {
            refuser(413, 'Une photo est trop lourde (8 Mo au maximum).');
        }
        if ($erreur !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'][$i])) {
            refuser(400, 'Une photo n’a pas pu être reçue. Réessayez.');
        }
        if (count($pieces) >= PHOTOS_MAX) refuser(422, 'Cinq photos au maximum.');
        $taille = (int) $f['size'][$i];
        $total += $taille;
        if ($taille > PHOTO_MAX_OCTETS) refuser(413, 'Une photo est trop lourde (8 Mo au maximum).');
        if ($total > TOTAL_MAX_OCTETS) refuser(413, 'Les photos dépassent 20 Mo au total.');
        // Le type est lu dans le fichier lui-même, pas dans son nom
        $info = @getimagesize($f['tmp_name'][$i]);
        $type = $info['mime'] ?? '';
        if ($type !== 'image/jpeg' && $type !== 'image/png') refuser(422, 'Les photos doivent être au format JPG ou PNG.');
        $pieces[] = [
            'nom' => sprintf('photo-%d.%s', count($pieces) + 1, $type === 'image/png' ? 'png' : 'jpg'),
            'type' => $type,
            'contenu' => file_get_contents($f['tmp_name'][$i]),
        ];
    }
}

// ---------- E-mail ----------
$texte = implode("\r\n", [
    'Nouvelle demande de devis depuis le site ' . NOM_SITE . '.',
    '',
    'Nom : ' . $nom,
    'Téléphone : ' . $telephone,
    'E-mail : ' . ($email !== '' ? $email : '-'),
    'Véhicule : ' . ($vehicule !== '' ? $vehicule : '-') . ($annee !== '' ? ' (' . $annee . ')' : ''),
    'Prestations : ' . ($prestations ? implode(', ', $prestations) : '-'),
    '',
    'Projet :',
    $projet !== '' ? $projet : '-',
    '',
    'Photos jointes : ' . count($pieces),
    'Envoyée depuis la page ' . ($page !== '' ? $page : '?') . ', le ' . date('d/m/Y à H:i') . '.',
]);

$frontiere = 'fc-' . bin2hex(random_bytes(12));
$entetes = [
    'From: ' . enTeteEncode(NOM_SITE) . ' <' . EXPEDITEUR . '>',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="' . $frontiere . '"',
];
// Répondre à l'e-mail écrit directement au client
if ($email !== '') $entetes[] = 'Reply-To: ' . enTeteEncode($nom) . ' <' . $email . '>';

$corps = "--$frontiere\r\n"
    . "Content-Type: text/plain; charset=UTF-8\r\n"
    . "Content-Transfer-Encoding: base64\r\n\r\n"
    . chunk_split(base64_encode($texte));
foreach ($pieces as $p) {
    $corps .= "--$frontiere\r\n"
        . "Content-Type: {$p['type']}; name=\"{$p['nom']}\"\r\n"
        . "Content-Transfer-Encoding: base64\r\n"
        . "Content-Disposition: attachment; filename=\"{$p['nom']}\"\r\n\r\n"
        . chunk_split(base64_encode($p['contenu']));
}
$corps .= "--$frontiere--\r\n";

$envoye = mail(DESTINATAIRE, enTeteEncode('Demande de devis : ' . $nom), $corps, implode("\r\n", $entetes), '-f' . EXPEDITEUR);
if (!$envoye) refuser(500, 'L’envoi n’a pas abouti.');

repondre(200, ['ok' => true]);
