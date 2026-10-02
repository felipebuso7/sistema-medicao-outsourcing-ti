# Ciclos de faturamento por empresa

## Objetivo

Permitir que cada empresa tenha um período de medição, data programada de envio e prazo de contestação próprios, sem alterar o histórico financeiro já consolidado.

## Regra de segurança da primeira entrega

- A migração `202610010047_company_billing_cycles.sql` é estritamente aditiva: ela não altera `billing_periods`, `billings`, itens, ajustes, documentos ou lotes fiscais existentes.
- Nenhuma empresa é habilitada automaticamente. Toda política começa em **planejamento**.
- O sistema bloqueia a habilitação enquanto houver fechamento global aberto, calculado, em revisão ou com envio em andamento.
- A política configurada não recalcula BMs nem movimenta ajustes existentes.

## Modelo de ciclo

O ciclo é definido pelo seu primeiro dia. Isso evita lacunas entre períodos:

| Início | Intervalo resultante |
| --- | --- |
| Dia 01 | Dia 01 ao último dia do mês |
| Dia 26 | Dia 26 ao dia 25 do mês seguinte |

O dia de envio pode ser configurado no próprio mês de encerramento ou no mês seguinte. Dias inexistentes em meses curtos são automaticamente limitados ao último dia do mês.

## Próxima etapa de ativação

Após o encerramento fiscal atualmente em curso, a segunda entrega criará fechamentos individualizados por empresa. A migração `202610020048_company_billing_period_foundation.sql` preserva todas as competências antigas como períodos globais de legado (`company_id` vazio) e abre espaço para novos períodos por empresa. Nenhum período já iniciado será convertido.

Antes da aplicação em produção, validar no Supabase que não existe fechamento global aberto. A migração não deve ser aplicada simultaneamente a uma alteração operacional de faturamento; primeiro aplica-se o schema aditivo, depois publica-se a interface e, por fim, habilitam-se empresas uma a uma.
