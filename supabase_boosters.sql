-- Nouveau type de booster (à lancer AVANT de déployer le code qui l'utilise). Ajout seul : rien n'est modifié ni supprimé.
ALTER TYPE "PackType" ADD VALUE IF NOT EXISTS 'VIREE';
