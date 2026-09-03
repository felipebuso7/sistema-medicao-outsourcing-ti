# Matriz inicial de permissões

| Recurso | ADMIN | TI_BILLING | TI_VIEWER | FISCAL | AUDITOR |
|---|---:|---:|---:|---:|---:|
| Perfil próprio | leitura | leitura | leitura | leitura | leitura |
| Usuários e papéis | gestão | — | — | — | leitura |
| Inventário | gestão | gestão | leitura | leitura limitada | leitura |
| Configuração comercial | gestão | gestão | leitura | leitura limitada | leitura |
| Precificação | gestão | gestão | leitura | leitura | leitura |
| Ajustes | gestão | gestão | leitura | leitura elegível | leitura |
| Cobranças | gestão | gestão | leitura | leitura aprovadas | leitura |
| Lotes fiscais | gestão | leitura | — | gestão | leitura |
| Auditoria | leitura | — | — | — | leitura |

“Gestão” nunca implica exclusão física de registros financeiros. As políticas específicas de módulos serão adicionadas com suas migrations e testadas por papel.
