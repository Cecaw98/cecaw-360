-- Références des prospects créés sur le terrain : PRO-<année>-<numéro>.
-- Démarre à 500000 : les numéros inférieurs sont réservés au seed de démonstration.
CREATE SEQUENCE IF NOT EXISTS prospect_reference_seq START WITH 500000 INCREMENT BY 1 NO CYCLE;
