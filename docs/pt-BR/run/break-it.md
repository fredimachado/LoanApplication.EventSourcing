# Quebre você mesmo

::: tip Em resumo
É quebrando um sistema que se aprende mais sobre ele. Esta página tem cinco exercícios: parar o Credit Check, iniciá-lo
de novo, reiniciar a aplicação web, deixar dois analistas decidirem no mesmo instante e parar o KurrentDB. Cada um diz o
que fazer, o que esperar e por que acontece. Não importa o que você pare: assim que aquilo volta, os pedidos continuam de
onde estavam.
:::

## Antes de começar {#before-you-start}

Imagine mandar para casa, no meio do dia, quem cuida da mesa de crédito. As pastas se acumulam na mesa, mas ninguém as
rasga, e o resto do banco continua aberto. Os primeiros exercícios são esse dia. O último é o dia em que a sala do
arquivo está trancada.

Suba o exemplo como [Rode com o Aspire](/pt-BR/run/aspire) mostra e ponha duas janelas lado a lado: a página
**Applications** da aplicação web e o painel do Aspire. Nada do que você fizer aqui causa um dano duradouro. No pior
caso, você perde alguns pedidos fictícios.

Você para e inicia um programa pela linha dele no painel, ou pela CLI do Aspire, na raiz do repositório:

```sh
aspire resource credit-check stop
aspire resource credit-check start
```

Os nomes a usar são `credit-check`, `decision-engine`, `underwriting-webapp` e `automated-applicants`.

## 1. Pare o Credit Check {#_1-stop-credit-check}

**Faça.** Pare o `credit-check`. Na aplicação web, clique em **Simulate application** três vezes.

**Espere ver.** Três linhas novas aparecem na hora e dizem **Submitted**. O score de crédito diz "Pending" (pendente).
Nada mais acontece com elas, por mais que você espere. Todo o resto funciona: você pode abrir os pedidos e pode decidir
um mais antigo que precise de análise.

**Por quê.** A aplicação web guarda um evento `LoanRequested` no [KurrentDB](https://www.kurrent.io/) e termina ali. Ela
não chama o Credit Check, então não percebe que ele sumiu. Os três eventos esperam na lista do Credit Check, que o
KurrentDB mantém no grupo `credit-check` da [assinatura persistente](/pt-BR/concepts/persistent-subscriptions).

Se você assistir à página How it works durante este exercício, os pontos ainda vão até a caixa do Credit Check e param
ali. A página desenha para onde um evento vai em seguida. Ela não sabe se o worker está rodando.

## 2. Inicie de novo {#_2-start-it-again}

**Faça.** Inicie o `credit-check` e continue olhando para as três linhas.

**Espere ver.** Uma depois da outra, com uns dois segundos de intervalo, elas passam para **Credit checked** e depois
para **Approved**, **Denied** ou **Needs review**. Em **Structured logs**, no painel, o `credit-check` escreve
"Subscribed to" com o nome do seu stream e do seu grupo e depois uma linha "Credit checked for" por pedido.

**Por quê.** O grupo lembra quais eventos foram feitos, mesmo sem nenhum worker conectado. Um worker que volta
simplesmente recebe o próximo. Os dois segundos são a pausa que o worker faz depois de cada evento.

Essa é a recompensa de ter programas que não chamam uns aos outros. Ninguém precisou enviar nada de novo. Tente o mesmo
com o `decision-engine`: os pedidos então param um passo depois, em **Credit checked**.

## 3. Reinicie a aplicação web {#_3-restart-the-web-app}

**Faça.**

1. Anote o número do quadro **Total**.
2. Pare o `underwriting-webapp`. Deixe a página aberta.
3. Inicie o `automated-applicants`, que envia quatro pedidos, e espere uns 15 segundos.
4. Inicie o `underwriting-webapp`.

**Espere ver.** Enquanto a aplicação web está parada, o rótulo no canto diz **Reconnecting…**, e a página mantém a lista
que tinha. Depois do início, o rótulo volta para **Live** e **Total** tem quatro a mais. Os quatro pedidos já têm score e
resultado, embora a aplicação web tenha ficado fora o tempo todo.

Em **Structured logs**, o `underwriting-webapp` diz "Read model caught up with" e o número de pedidos.

**Por quê.** A aplicação web guarda a lista em memória e em nenhum outro lugar, então pará-la jogou a lista fora. Ao
iniciar, ela leu de novo os eventos de todos os pedidos, desde o primeiro, e montou a lista outra vez. É a
[assinatura catch-up](/pt-BR/concepts/catch-up-subscriptions) trabalhando, e a lista é um
[modelo de leitura](/pt-BR/concepts/read-models). Depois a página aberta se reconectou e pediu a lista inteira.

Ler tudo a cada início é simples e rápido o bastante para alguns milhares de eventos.
[Mais carga](/pt-BR/beyond/scaling) diz o que fazer quando deixa de ser.

## 4. Deixe dois analistas decidirem ao mesmo tempo {#_4-let-two-underwriters-decide-at-once}

Você precisa de um pedido que diga **Needs review**. Se não houver nenhum, simule até aparecer.

Duas janelas do navegador não servem aqui. Assim que um analista decide, a atualização ao vivo tira o formulário da outra
janela. Um script consegue enviar as duas decisões quase no mesmo instante.

**Faça.** Abra o pedido e copie o id longo do nome do stream, a parte depois de `loanRequest-`. Coloque-o na primeira
linha e rode o script. A versão em PowerShell precisa do PowerShell 7.

::: code-group
```sh [Bash]
ID=put-the-id-here
for WHO in Ana Ben; do
  curl -ks -w " <- $WHO got %{http_code}\n" -X POST \
    -H "Content-Type: application/json" \
    -d "{\"decision\":\"Approve\",\"underwriter\":\"$WHO\",\"reason\":\"Stable income\"}" \
    "https://localhost:7061/api/applications/$ID/decision" &
done
wait
```
```powershell [PowerShell]
$id = 'put-the-id-here'
'Ana', 'Ben' | ForEach-Object -Parallel {
  $body = @{ decision = 'Approve'; underwriter = $_; reason = 'Stable income' } |
    ConvertTo-Json
  $answer = Invoke-WebRequest `
    "https://localhost:7061/api/applications/$using:id/decision" `
    -Method Post -ContentType 'application/json' -Body $body `
    -SkipCertificateCheck -SkipHttpErrorCheck
  "$_ got $($answer.StatusCode) $($answer.Content)"
}
```
:::

**Espere ver.** Um deles recebe `202`, que significa aceito. O outro recebe `409`, que significa conflito, com uma de
duas mensagens:

- "This application changed while you were deciding. Refresh and try again." (o pedido mudou enquanto você decidia)
- "This application is no longer waiting for manual review." (o pedido não espera mais análise manual)

Quem ganha é questão de sorte. Na aplicação web, o stream tem uma única decisão, `#3`, com o nome de quem ganhou.

**Por quê.** Há duas verificações, uma atrás da outra.

A aplicação web primeiro olha a própria lista. Se o evento de quem ganhou já voltou do KurrentDB, o pedido não está mais
esperando, e quem perdeu recebe a segunda mensagem. Mas a lista está sempre um pouco atrasada. Quando as duas
requisições chegam quase no mesmo instante, as duas veem um pedido em espera, e as duas passam.

Por isso a aplicação web acrescenta a decisão com uma condição:

```csharp
await client.AppendToStreamAsync(
    $"loanRequest-{id:N}",
    StreamState.StreamRevision(accepted.ExpectedRevision),
    [accepted.Event.Serialize()],
    cancellationToken: ct);
```

`ExpectedRevision` é o número do último evento que a aplicação web viu, aqui o 2. O KurrentDB só acrescenta o evento se o
2 ainda for o último. A primeira decisão vira o número 3. Para a segunda, a condição já não vale, o KurrentDB a recusa, e
quem perdeu recebe a primeira mensagem. [Versões e conflitos](/pt-BR/concepts/concurrency) explica a ideia por completo.

## 5. Pare o KurrentDB {#_5-stop-kurrentdb}

Desta vez você tira a única parte de que todas as outras precisam.

::: warning Pare com o Docker, não com o painel
Quando o Aspire inicia um contêiner do KurrentDB que estava parado, ele o substitui por outro, vazio, como
[Rode com o Aspire](/pt-BR/run/aspire#what-stays-when-you-stop) explica. Isso inclui parar e iniciar pelo painel. O
Docker inicia de novo o mesmo contêiner, com os dados.
:::

**Faça.** Descubra o nome do contêiner:

```sh
docker ps --filter publish=32113 --format "{{.Names}}"
```

Clique em **Simulate application** quatro vezes. Pare o contêiner logo em seguida, enquanto algumas linhas ainda dizem
**Submitted**:

```sh
docker stop <name>
```

Depois clique em **Simulate application** mais uma vez.

**Espere ver.**

- A página Applications ainda mostra todos os pedidos, e o rótulo ainda diz **Live**. A lista está na memória da
  aplicação web, e o rótulo só fala da conexão entre o seu navegador e a aplicação web.
- As linhas que não tinham terminado ficam onde estão.
- **Simulate application** falha depois de um momento com "The server answered 500." (o servidor respondeu 500).
- Em **Structured logs**, os dois workers e a aplicação web escrevem um erro que termina com "dropped; resubscribing.",
  várias e várias vezes.

**Faça.** Inicie o contêiner de novo e não mexa em mais nada:

```sh
docker start <name>
```

**Espere ver.** Depois de alguns segundos os erros param, e cada worker escreve "Subscribed to". Os pedidos em aberto
continuam: recebem o score e o resultado, um depois do outro. Clique em **Simulate application** de novo, e o pedido novo
também passa. Você não reiniciou nenhum programa.

**Por quê.** Os workers e a aplicação web leem as suas assinaturas num laço. Quando a conexão cai, eles registram o erro no
log, esperam dois segundos e assinam de novo, quantas vezes for preciso. Os eventos que esperavam estão seguros no
KurrentDB, e a posição de cada grupo também. Um evento que um worker começou e não terminou é entregue de novo.

[O que acontece quando uma parte falha](/pt-BR/operations/failures) mostra o código desse laço.

::: details Linhas que você talvez veja depois de reiniciar
Você pode encontrar algumas linhas "was already handled" (já foi tratado) nos logs dos workers. Elas são normais.

O KurrentDB não anota a posição de um grupo depois de cada evento. Com as configurações que o exemplo usa, ele faz isso
depois de pelo menos dez. Ao reiniciar, ele volta à última posição que anotou e entrega de novo os eventos que vieram
depois. Se ele ainda não anotou nenhuma posição, recomeça no primeiro evento.

O trabalho desses eventos já está feito, então a condição para acrescentar não vale mais. O KurrentDB recusa o segundo
score, e o worker entende isso como "já foi tratado", confirma o evento e segue em frente.
[Duplicatas, novas tentativas e estacionamento](/pt-BR/concepts/delivery) conta a história toda.

Se um pedido ficar para trás, o evento dele provavelmente foi estacionado pouco antes de o KurrentDB sair do ar. Os logs
têm então uma linha "Failed to handle event", e [Eventos estacionados](/pt-BR/operations/parked-events) mostra como
enviá-lo de novo.
:::

::: details Mais fundo: pare um worker entre guardar e dizer "pronto"
Um worker guarda o evento dele e depois avisa o KurrentDB de que terminou, o **ack**. E se ele parar entre as duas
coisas? O intervalo é curto demais para acertar à mão, mas um depurador consegue mantê-lo aberto.

1. Suba o AppHost com o depurador da sua IDE em vez de `aspire start`.
2. Ponha um breakpoint no primeiro `await subscription.Ack(resolvedEvent);` de
   [`PersistentSubscriptionExtensions.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/PersistentSubscriptionExtensions.cs),
   o que vem logo depois de `await handle(...)`.
3. Simule um pedido. Quando o breakpoint é atingido no Credit Check, o score está guardado, mas não confirmado. Encerre o
   processo do Credit Check pelo sistema operacional, por exemplo no Gerenciador de Tarefas ou com `kill`. O Decision
   Engine roda o mesmo código, então ele também pode parar no breakpoint. Deixe esse continuar.
4. Deixe o depurador continuar, tire o breakpoint e inicie o `credit-check` de novo no painel.

O KurrentDB nunca ouviu "pronto", então entrega o mesmo pedido outra vez. O Credit Check sorteia um segundo score e tenta
guardá-lo depois do evento 0. O evento 1 já existe, então o KurrentDB recusa. O pedido fica com o primeiro score, e o
Credit Check escreve "Event 0 in 'loanRequest-…' was already handled." no log.
:::

<div class="deeper">

**Para ir mais fundo:** [O que acontece quando uma parte falha](/pt-BR/operations/failures) passa por cada programa e
pelo que se recupera sozinho. [Solução de problemas](/pt-BR/operations/troubleshooting) parte do que você vê na tela.

</div>
