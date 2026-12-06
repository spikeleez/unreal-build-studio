# Changelog — Unreal Build Studio

Todas as mudanças notáveis do **Unreal Build Studio** são documentadas neste arquivo em formato Markdown (`.md`) e lidas automaticamente pelo workflow de Release e pela janela de **Novidades da Versão (Patch Notes)** do aplicativo.

---

## [v1.1.0] — Experiência Visual Refinada, Perfil, Sons e Navegação Flexível

### Novidades

- **Tela de Boas-vindas interativa**: escolha seu apelido, o tema visual (`Claro`, `Cinza` ou `Escuro`) e o estilo da barra lateral já na primeira abertura.
- **Barra lateral adaptável (`Ícones e textos` ou `Somente ícones`)**: alterne a qualquer momento pelo botão de recolher no topo da navegação ou nas configurações, com suporte a tooltips rápidos no modo compacto.
- **Perfil do usuário e assinatura de exportação**: personalize como o aplicativo chama você e assine automaticamente arquivos `.buildprofile.json` exportados para compartilhar com a equipe.
- **Tela única de Configurações com busca em tempo real**: role por todas as categorias sem precisar trocar de abas e filtre qualquer opção por nome, categoria ou palavra-chave.
- **Sons e modos personalizados de notificação**: configure alertas ao concluir etapas ou pipelines entre `Mensagem e som`, `Somente mensagem`, `Somente som` ou `Desativadas`, com escolha de timbre, volume e teste imediato.
- **Janela automática de Patch Notes (`.md`)**: a cada nova atualização instalada, confira o resumo formatado diretamente das notas da Release no GitHub.

### Melhorias de Design e UI/UX

- **Gradientes elegantes de perfil**: as cores de cada perfil agora formam gradientes suaves nas abas ativas, botões principais, cartões em destaque e na iluminação ambiente da janela.
- **Coerência geométrica e tipográfica**: padronização dos cantos arredondados (`12px` em controles e cartões, `16px` em janelas/modais), altura de controles (`40px`) e escala tipográfica consistente em todas as telas.
- **Mais respiro visual**: espaçamentos revisados entre cartões, tabelas, formulários e diálogos para leitura confortável sem compactação excessiva.
- **Bandeja do Windows redesenhada**: hierarquia clara de fontes, espaçamentos equilibrados, indicadores de progresso refinados e diálogos alinhados ao sistema visual.

---

## [v1.0.5] — Atualizações Automáticas, Bandeja do Windows e Tema Escuro (Onyx)

### Destaques

- **Auto-updater integrado**: verificação e download em segundo plano via GitHub Releases com assinatura Tauri.
- **Operação completa pela Bandeja do Windows**: acompanhe o progresso da pipeline, troque de perfil e dispare builds sem abrir a janela principal.
- **Três temas visuais**: suporte completo aos modos `Claro`, `Cinza` e `Escuro` com transição circular suave.
