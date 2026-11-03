-- SOMENTE LEITURA. Usar só se a 0017 parar com "Sobrou chave estrangeira simples ...".
-- Lista a(s) chave(s) simples que a 0017 não conhece, com o NOME REAL. Antes da 0017, num banco normal: 0 linhas.
select c.conname as nome_real, c.conrelid::regclass::text as tabela, c.confrelid::regclass::text as aponta_para
  from pg_constraint c
 where c.contype = 'f'
   and c.conrelid in ('public.lancamentos'::regclass, 'public.recorrentes'::regclass, 'public.provisoes'::regclass, 'public.orcamentos'::regclass)
   and c.confrelid in ('public.categorias'::regclass, 'public.formas_pagamento'::regclass, 'public.recorrentes'::regclass)
   and array_length(c.conkey, 1) = 1
   and c.conname not in ('lancamentos_categoria_id_fkey', 'lancamentos_forma_pagamento_id_fkey', 'lancamentos_recorrente_id_fkey',
                         'recorrentes_categoria_id_fkey', 'recorrentes_forma_pagamento_id_fkey', 'provisoes_categoria_id_fkey',
                         'orcamentos_categoria_id_fkey')
 order by 2, 1;
