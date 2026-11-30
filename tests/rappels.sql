reset role;
-- Test des rappels (en tant que propriétaire) : un moment dans 5 min, un autre dans 30 min
insert into moments (jour, debut, titre, pour) values
  ((now() at time zone 'Europe/Paris')::date, ((now() at time zone 'Europe/Paris') + interval '5 minutes')::time, 'Discours test', '{Team}'),
  ((now() at time zone 'Europe/Paris')::date, ((now() at time zone 'Europe/Paris') + interval '30 minutes')::time, 'Trop tard', '{Team}');
do $$ declare n int; begin
  if ((now() at time zone 'Europe/Paris') + interval '5 minutes')::date <> (now() at time zone 'Europe/Paris')::date then raise notice 'rappels : test sauté (minuit)'; return; end if;
  n := envoyer_rappels(); if n <> 1 then raise exception 'ÉCHEC : 1 rappel attendu, % envoyés', n; end if;
  n := envoyer_rappels(); if n <> 0 then raise exception 'ÉCHEC : le rappel est renvoyé deux fois'; end if;
  raise notice '✅ Rappels OK';
end $$;

-- Wizz de rappel : un moment dans 45 min, avec un wizz 1 h avant pour Témoin 1 seulement
insert into moments (jour, debut, titre, lieu, pour, wizz_minutes, wizz_pour) values
  ((now() at time zone 'Europe/Paris')::date, ((now() at time zone 'Europe/Paris') + interval '45 minutes')::time, 'Coiffure test', 'Chambre', '{Team}', 60, '{Témoin 1}');
do $$ declare n int; w wizz; begin
  if ((now() at time zone 'Europe/Paris') + interval '45 minutes')::date <> (now() at time zone 'Europe/Paris')::date then raise notice 'wizz de rappel : test sauté (minuit)'; return; end if;
  n := envoyer_rappels(); if n <> 1 then raise exception 'ÉCHEC : 1 wizz de rappel attendu, % envoyés', n; end if;
  select * into w from wizz where de = 'Rappel';
  if w.pour_id <> (select id from personnes where prenom = 'Témoin 1') then raise exception 'ÉCHEC : le wizz de rappel va à la mauvaise personne'; end if;
  if w.message not like 'Dans 1 h (%) : Coiffure test' || E'\n📍 Chambre' then raise exception 'ÉCHEC : message du wizz de rappel : %', w.message; end if;
  n := envoyer_rappels(); if n <> 0 then raise exception 'ÉCHEC : le wizz de rappel part deux fois'; end if;
  raise notice '✅ Wizz de rappel OK';
end $$;

-- « Es-tu dispo ? » : question aux 2 témoins, l'un dit oui, l'autre non ; seul celui qui a dit oui a ses rappels
insert into moments (jour, debut, titre, lieu, pour, dispo_pour) values ('2030-03-10', '16:30', 'Charger le camion test', 'Chez Sobehk', '{Team}', '{Témoin 1,Témoin 2}');
do $$ declare n int; q1 bigint; q2 bigint; e jsonb; begin
  if envoyer_rappels('2030-03-08 02:00') <> 0 then raise exception 'ÉCHEC : question « dispo ? » envoyée la nuit'; end if;
  n := envoyer_rappels('2030-03-08 12:00'); if n <> 2 then raise exception 'ÉCHEC : 2 questions « dispo ? » attendues, % envoyées', n; end if;
  if envoyer_rappels('2030-03-08 12:05') <> 0 then raise exception 'ÉCHEC : la question « dispo ? » part deux fois'; end if;
  select id into q1 from wizz where moment_cle is not null and pour_id = (select id from personnes where prenom = 'Témoin 1');
  select id into q2 from wizz where moment_cle is not null and pour_id = (select id from personnes where prenom = 'Témoin 2');
  if not exists (select 1 from jsonb_array_elements(mes_wizz((select code from personnes where prenom = 'Témoin 1'))->'recus') x where (x->>'id')::bigint = q1 and (x->>'dispo')::boolean) then raise exception 'ÉCHEC : la question n''arrive pas comme question'; end if;
  perform repondre_wizz((select code from personnes where prenom = 'Témoin 1'), q1, '✅ Je suis dispo');
  perform repondre_wizz((select code from personnes where prenom = 'Témoin 2'), q2, '❌ Pas dispo');
  e := mon_espace((select code from personnes where prenom = 'Témoin 1'));
  if (select x->'dispos' from jsonb_array_elements(e->'moments') x where x->>'titre' = 'Charger le camion test') <> '["Témoin 1"]'::jsonb then
    raise exception 'ÉCHEC : liste des dispos : %', (select x->'dispos' from jsonb_array_elements(e->'moments') x where x->>'titre' = 'Charger le camion test'); end if;
  if envoyer_rappels('2030-03-09 12:00') <> 0 then raise exception 'ÉCHEC : question ou rappel en trop'; end if;
  n := envoyer_rappels('2030-03-09 16:31'); if n <> 1 then raise exception 'ÉCHEC : 1 rappel la veille attendu, % envoyés', n; end if;
  n := envoyer_rappels('2030-03-10 15:31'); if n <> 1 then raise exception 'ÉCHEC : 1 rappel 1 h avant attendu, % envoyés', n; end if;
  if exists (select 1 from wizz where de = 'Rappel' and message like '%camion test%' and pour_id = (select id from personnes where prenom = 'Témoin 2')) then
    raise exception 'ÉCHEC : celui qui n''est pas dispo reçoit un rappel'; end if;
  raise notice '✅ Questions « dispo ? » OK';
end $$;

-- Wizz la veille + 1 h avant (wizz_veille)
insert into moments (jour, debut, titre, pour, wizz_minutes, wizz_pour, wizz_veille) values ('2030-04-10', '08:15', 'Installation test', '{Team}', 60, '{Témoin 2}', true);
do $$ declare n int; begin
  if envoyer_rappels('2030-04-09 08:00') <> 0 then raise exception 'ÉCHEC : rappel de la veille trop tôt'; end if;
  n := envoyer_rappels('2030-04-09 08:16'); if n <> 1 then raise exception 'ÉCHEC : 1 wizz la veille attendu, % envoyés', n; end if;
  if (select message from wizz where message like 'Demain à 08h15 : Installation test%') is null then raise exception 'ÉCHEC : message de la veille'; end if;
  n := envoyer_rappels('2030-04-10 07:16'); if n <> 1 then raise exception 'ÉCHEC : 1 wizz 1 h avant attendu, % envoyés', n; end if;
  raise notice '✅ Wizz la veille OK';
end $$;

-- Répondre depuis l'appli (dire_dispo) : seulement si on est concerné
do $$ declare mid bigint; begin
  select id into mid from moments where titre = 'Charger le camion test';
  if dire_dispo((select code from personnes where prenom = 'DJ'), mid, true) then raise exception 'ÉCHEC : quelqu''un de non concerné répond'; end if;
  if not dire_dispo((select code from personnes where prenom = 'Témoin 2'), mid, true) then raise exception 'ÉCHEC : dire_dispo refusé'; end if;
  if not (select dispo from dispos d join personnes p on p.id = d.personne_id where p.prenom = 'Témoin 2' and d.moment_cle like '%camion test') then raise exception 'ÉCHEC : changement d''avis non gardé'; end if;
  raise notice '✅ dire_dispo OK';
end $$;
