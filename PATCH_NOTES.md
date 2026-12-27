## [v2.7.3] — Hotfix · Envio para a Steam na branch default

### Correções

- **Envio com a branch `default` não falha mais**: a Steam não deixa ativar a `default` pelo upload e recusava a build inteira no final (*Failed to commit build*). Agora a build sobe sem ativar nenhuma branch, e o app avisa nas configurações, nas verificações e no log que ela precisa ser colocada na `default` pela página de builds do Steamworks, com o link.
- **Pasta certa ao enviar uma build pronta**: ao escolher a pasta de um zip extraído, que costuma ficar dentro de outra com o mesmo nome, o app encontra sozinho a pasta da plataforma (`Windows`). Antes ele enviava a pasta de fora, e o executável ia para o lugar errado na Steam. Se não houver nenhum `.exe` na raiz do que será enviado, as verificações avisam.
- **Branch mostrada do jeito certo**: sem branch configurada, a tela de Build, a bandeja e as notificações diziam que a build ia para a `default`. Agora dizem que ela só é enviada, sem ativar branch.
