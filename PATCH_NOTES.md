## [v2.3.0] — Webhooks Personalizáveis, Preview ao Vivo e Links Automáticos na Nuvem

### Novidades

- **Links automáticos para pastas na nuvem nos webhooks**: quando a build (a pasta principal, o `.zip` ou um destino de armazenamento configurado) é salva no **Google Drive**, **Dropbox** ou **OneDrive**, a notificação de conclusão passa a incluir automaticamente o link clicável direto para a pasta dos arquivos na nuvem.
  - Pastas locais do computador nunca têm o caminho real exposto na mensagem.
  - Suporte nativo ao Google Drive for Desktop via metadados do DriveFS, Dropbox (`info.json`), OneDrive/SharePoint e campo opcional de link manual para serviços externos ou pastas compartilhadas específicas.
- **Personalização de mensagens de webhook com chaves (`{...}`)**: além de manter o card rico como padrão, agora é possível escolher quais campos aparecem no card ou editar título, corpo em Markdown e rodapé usando chaves inseríveis com um clique (`{project}`, `{version}`, `{build}`, `{branch}`, `{duration}`, `{steamBuildId}`, `{cloudLink}`, `{releaseNotes}` e mais).
  - Blocos condicionais como `{#cloud}...{/cloud}`, `{#releaseNotes}...{/releaseNotes}` e `{#steam}...{/steam}` só são exibidos quando há dados disponíveis, evitando linhas vazias.
  - Presets prontos para aplicar em um clique (**Card padrão**, **Compacto com nuvem** e **Playtest / QA**).
- **Preview em tempo real e envio de teste fiel ao canal**: visualize na própria tela de Notificações como a mensagem vai aparecer no Discord, Slack ou JSON genérico para cada evento (**Concluída**, **Iniciada**, **Falha**, **Cancelada** e **Teste**), com status da detecção de nuvem, botão para testar o link e envio de teste usando exatamente o evento selecionado no preview.
