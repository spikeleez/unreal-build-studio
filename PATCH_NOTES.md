## [v2.5.2] — Hotfix · Upload na Steam com Staging Temporário do Google Drive

### Correções

- **Limpeza local adiada para o fim da pipeline (Google Drive + Steam)**: corrigido o erro `ContentRoot do Depot ... não existe: ''` quando o perfil usa upload direto para o Google Drive com limpeza local automática junto com o upload para a Steam. A pasta temporária da build agora só é removida após o SteamPipe Upload, os hooks de sucesso e o cálculo de tamanho no histórico concluírem.
- **Preservação da build em falhas na Steam**: caso o upload para a Steam falhe após o envio para a nuvem, a pasta da build permanece em disco para permitir usar **Repetir somente upload** sem recompilar.
