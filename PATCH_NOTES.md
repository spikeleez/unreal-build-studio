## [v2.6.0] — Builds Multi-Configuração em Fila (Development, Shipping, DebugGame, Test)

### Novidades

- **Seletor multi-configuração com checkboxes**: selecione 1 ou mais configurações da Unreal (**Shipping**, **Development**, **DebugGame**, **Test**) no mesmo dropdown de *Configuração* (salvo no perfil, no `unreal-build.config.json` e na exportação `.json`).
- **Execução automática em fila**: ao iniciar a build com várias configurações marcadas (pelo Hub, Overlay, tela de plataforma ou Fila), o app roda todas em sequência na fila, cada uma com seu próprio progresso, log e entrada no histórico.
- **Compactação `.zip` separada por configuração**: cada configuração gera sua própria pasta e arquivo `.zip` separado (ex.: `MeuJogo_Shipping.zip` e `MeuJogo_Development.zip`), mesmo em presets que não usam `{Config}`, com retenção de disco por configuração e prévia ao vivo de todas as saídas na árvore.
