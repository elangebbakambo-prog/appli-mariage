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
