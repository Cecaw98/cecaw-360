-- Références des missions créées par l'application : MIS-<année>-<numéro>.
-- La séquence démarre à 500000 : les références inférieures sont réservées au seed de
-- démonstration, qui les calcule de façon déterministe.
CREATE SEQUENCE IF NOT EXISTS mission_reference_seq START WITH 500000 INCREMENT BY 1 NO CYCLE;
