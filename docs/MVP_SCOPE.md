# Escopo do MVP

## Entregue nesta primeira versão

- Dashboard operacional e checklist de fechamento.
- Inventário pesquisável com mapeamento e inconsistências visíveis.
- Catálogo, preços com vigência e resolução por especificidade.
- Responsáveis por empresa/obra.
- Débito, crédito e substituição associados ou não a um serial.
- Prévia de medição.
- Geração idempotente com snapshot imutável.
- Histórico com recorrente, ajustes, total e status.
- PDF de duas páginas próximo ao boletim fornecido.
- Simulação de envio com bloqueio de duplicidade.
- Banco local SQLite via Prisma e seed demonstrativo.
- Testes unitários do domínio.

## Preparado, mas dependente de dados/configuração

- Provider de API Milldesk.
- Importação CSV/XLSX e Google Sheets.
- SMTP/Gmail real.
- PostgreSQL em Docker.
- Armazenamento persistente de PDFs.
- Agendamento mensal externo.

Esses itens não devem ser ativados sem credenciais próprias de teste, contrato real da API e autorização explícita para efeitos externos.

## Critérios operacionais

- Gerar novamente a mesma competência/unidade não duplica a medição.
- Preços posteriores não alteram snapshots existentes.
- Ativo sem catálogo ou preço bloqueia a geração.
- Envio sem destinatário ou repetido é bloqueado.
- `EMAIL_MODE=dry-run` é o padrão e não dispara mensagens.
