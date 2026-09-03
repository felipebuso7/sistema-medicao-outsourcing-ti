# Sprint 5 — BillingEngine

Motor puro `billing-engine-v1`, sem dependência de UI ou banco. Datas são calculadas como calendário UTC e os limites são inclusivos. O proporcional usa dias reais da competência e aritmética inteira com arredondamento half-up por item.

Ordem: base proporcional → substituição/override opcional → débitos/créditos/descontos → piso zero. Crédito excedente é registrado como `cappedCreditCents`; esta política precisa de homologação comercial antes de produção.

A pré-validação bloqueia ativo sem preço vigente, empresa, unidade, data válida, ajustes órfãos e erros de cálculo. O preview não persiste cobrança. Duplicidade definitiva será garantida pela constraint da Sprint 6.
