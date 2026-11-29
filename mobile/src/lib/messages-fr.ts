/**
 * The plain-language problems the app's checks return (profile, posts, business card, leads, saving) are written in
 * English once, next to the rule. This gives each one in French when the app is in French, so a French-speaking member
 * never sees an English message. Anything not listed (for example a message from the server) shows as it is.
 */
const FR: Record<string, string> = {
  "A post can be up to 5,000 characters.": "Une publication peut compter jusqu’à 5 000 caractères.",
  "A post can have up to 10 photos.": "Une publication peut contenir jusqu’à 10 photos.",
  "Add a title to your post.": "Ajoutez un titre à votre publication.",
  "Add your name so people can find you.": "Ajoutez votre nom pour qu’on puisse vous trouver.",
  "Anonymous questions are text only. Take out the photo, poll or business, or ask under your name.": "Les questions anonymes sont en texte seulement. Retirez la photo, le sondage ou l’entreprise, ou posez la question en votre nom.",
  "Check the email address.": "Vérifiez l’adresse courriel.",
  "Check the phone number.": "Vérifiez le numéro de téléphone.",
  "Choose a status.": "Choisissez un statut.",
  "Choose one of the styles.": "Choisissez un des styles.",
  "Could not save that. Try again.": "Impossible d’enregistrer. Réessayez.",
  "Could not save your details. Check your connection and try again.": "Impossible d’enregistrer vos détails. Vérifiez votre connexion et réessayez.",
  "Could not save your profile. Check your connection and try again.": "Impossible d’enregistrer votre profil. Vérifiez votre connexion et réessayez.",
  "Maple couldn’t answer right now. Try again in a minute.": "Maple ne peut pas répondre pour le moment. Réessayez dans une minute.",
  "Offers are for Plus members and Advisors.": "Les offres sont réservées aux membres Plus et aux conseillers.",
  "Only questions can be asked anonymously.": "Seules les questions peuvent être posées anonymement.",
  "Photos can be up to 5 MB.": "Les photos peuvent peser jusqu’à 5 Mo.",
  "Polls are turned off.": "Les sondages sont désactivés.",
  "Posting is limited to certain members right now. You can still react, reply and vote.": "La publication est réservée à certains membres pour le moment. Vous pouvez toujours réagir, répondre et voter.",
  "That contact email does not look right.": "Ce courriel de contact ne semble pas valide.",
  "That didn’t save. Try again.": "Ce n’a pas été enregistré. Réessayez.",
  "That email doesn’t look right.": "Ce courriel ne semble pas valide.",
  "That phone number does not look right.": "Ce numéro de téléphone ne semble pas valide.",
  "That phone number doesn’t look right.": "Ce numéro de téléphone ne semble pas valide.",
  "That photo could not be used. Please choose it again.": "Cette photo ne peut pas être utilisée. Choisissez-la de nouveau.",
  "That website doesn’t look right.": "Ce site web ne semble pas valide.",
  "Write something before posting.": "Écrivez quelque chose avant de publier.",
  "Write your question first.": "Écrivez d’abord votre question.",
  "Year founded needs to be a year, like 2012.": "L’année de fondation doit être une année, par exemple 2012.",
  "You can change your header 10 times a day. Try again tomorrow.": "Vous pouvez changer votre bannière 10 fois par jour. Réessayez demain.",
  "Your cover photo could not be saved. Please choose it again.": "Votre photo de couverture n’a pas été enregistrée. Choisissez-la de nouveau.",
  "Your post was not saved. Check your connection and try again.": "Votre publication n’a pas été enregistrée. Vérifiez votre connexion et réessayez.",
  "Your website needs to be a web address, like yourbusiness.ca.": "Votre site web doit être une adresse web, par exemple votreentreprise.ca.",
};
/** Messages with a number or a name in them. */
const PATTERNS: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^(.+) needs to be a web address, like linkedin\.com\/in\/yourname\.$/, (m) => `${m[1]} doit être une adresse web, par exemple linkedin.com/in/votrenom.`],
  [/^A poll can have up to (\d+) options\.$/, (m) => `Un sondage peut avoir jusqu’à ${m[1]} choix.`],
  [/^A poll needs (\d+) to (\d+) options of up to (\d+) characters\.$/, (m) => `Un sondage doit avoir de ${m[1]} à ${m[2]} choix de ${m[3]} caractères au plus.`],
];

export function inLang(msg: string, lang: "en" | "fr"): string {
  if (lang !== "fr" || !msg) return msg;
  if (FR[msg]) return FR[msg];
  for (const [re, f] of PATTERNS) { const m = re.exec(msg); if (m) return f(m); }
  return msg;
}
