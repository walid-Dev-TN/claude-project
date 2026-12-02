'use strict';
// Questionnaire d'évaluation (13 questions, réponse par émoticônes de 1 à 5)

const CATEGORIES = [
  { id: 'contenu',    icon: '📚', fr: 'Contenu de la formation',   ar: 'محتوى التكوين' },
  { id: 'formateur',  icon: '🧑‍🏫', fr: 'Compétences du formateur',  ar: 'كفاءة المكوّن' },
  { id: 'moyens',     icon: '🖥️', fr: 'Moyens pédagogiques',       ar: 'الوسائل البيداغوجية' },
  { id: 'conditions', icon: '🏢', fr: 'Conditions de la formation', ar: 'ظروف التكوين' },
  { id: 'global',     icon: '⭐', fr: 'Satisfaction globale',      ar: 'الرضا العام' },
];

const QUESTIONS = [
  { id: 'c1', cat: 'contenu',
    fr: 'Le contenu de la formation était clair et facile à comprendre.',
    ar: 'كان محتوى التكوين واضحا وسهل الفهم.' },
  { id: 'c2', cat: 'contenu',
    fr: 'Le contenu correspond à mon travail à La Poste.',
    ar: 'المحتوى يتماشى مع عملي بالبريد.' },
  { id: 'c3', cat: 'contenu',
    fr: 'Le programme et la durée étaient bien organisés.',
    ar: 'كان البرنامج والمدة منظمين جيدا.' },

  { id: 'f1', cat: 'formateur',
    fr: 'Le formateur maîtrise bien son sujet.',
    ar: 'المكوّن متمكن من موضوعه.' },
  { id: 'f2', cat: 'formateur',
    fr: 'Le formateur explique clairement.',
    ar: 'المكوّن يشرح بوضوح.' },
  { id: 'f3', cat: 'formateur',
    fr: 'Le formateur écoute et répond bien à nos questions.',
    ar: 'المكوّن يصغي ويجيب جيدا عن أسئلتنا.' },

  { id: 'm1', cat: 'moyens',
    fr: 'Les supports (documents, présentations) étaient utiles.',
    ar: 'الوثائق والعروض كانت مفيدة.' },
  { id: 'm2', cat: 'moyens',
    fr: 'Les exercices et exemples pratiques étaient utiles.',
    ar: 'التمارين والأمثلة التطبيقية كانت مفيدة.' },
  { id: 'm3', cat: 'moyens',
    fr: 'Le matériel (écran, projecteur, ordinateurs) fonctionnait bien.',
    ar: 'التجهيزات (شاشة، جهاز عرض، حواسيب) كانت تعمل جيدا.' },

  { id: 'd1', cat: 'conditions',
    fr: 'La salle était confortable et propre.',
    ar: 'كانت القاعة مريحة ونظيفة.' },
  { id: 'd2', cat: 'conditions',
    fr: 'L\'organisation (accueil, horaires, pauses) était bonne.',
    ar: 'كان التنظيم (الاستقبال، الأوقات، الاستراحات) جيدا.' },

  { id: 'g1', cat: 'global',
    fr: 'Je suis satisfait(e) de cette formation.',
    ar: 'أنا راض عن هذا التكوين.' },
  { id: 'g2', cat: 'global',
    fr: 'Je recommande cette formation à mes collègues.',
    ar: 'أنصح زملائي بهذا التكوين.' },
];

const SCALE = [
  { value: 1, emoji: '😡', fr: 'Pas du tout', ar: 'إطلاقا' },
  { value: 2, emoji: '🙁', fr: 'Peu',         ar: 'قليل' },
  { value: 3, emoji: '😐', fr: 'Moyen',       ar: 'متوسط' },
  { value: 4, emoji: '🙂', fr: 'Bien',        ar: 'جيد' },
  { value: 5, emoji: '😍', fr: 'Très bien',   ar: 'ممتاز' },
];

module.exports = { CATEGORIES, QUESTIONS, SCALE };
