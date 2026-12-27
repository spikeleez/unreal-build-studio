## [v2.7.2] — Hotfix · Uma versão por build com várias configurações

### Correções

- **Várias configurações na mesma versão**: uma build com Shipping + Development gerava uma versão para cada configuração (por exemplo, `0.1.0.21` e `0.1.0.22`), em pastas separadas. Agora todas as configurações da mesma build usam a versão com que ela começou e ficam na mesma pasta, no disco e no Google Drive, e o número só avança uma vez. Vale também para builds da fila e dos agendamentos, mesmo se uma das configurações falhar ou o app for reiniciado no meio.
