-- Nouveaux types de boosters (à lancer AVANT de déployer le code qui les utilise). Ajout seul : rien n'est modifié ni supprimé.
ALTER TYPE "PackType" ADD VALUE IF NOT EXISTS 'VIREE';
ALTER TYPE "PackType" ADD VALUE IF NOT EXISTS 'REFS';
