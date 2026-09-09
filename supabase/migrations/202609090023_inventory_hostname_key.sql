alter type public.asset_key_strategy add value if not exists 'HOSTNAME';

comment on type public.asset_key_strategy is
'Estratégia da chave estável do ativo; HOSTNAME é usado somente quando ID externo, serial e patrimônio estão ausentes.';
