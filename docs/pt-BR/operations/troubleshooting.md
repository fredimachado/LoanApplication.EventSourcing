# Solução de problemas

::: tip Em resumo
Os problemas que podem aparecer quando você roda este exemplo, cada um com o sintoma que você vê, a causa e a correção.
Muitos deles se resumem a um programa que está parado, ou que está rodando mas já não ouve. As explicações mais longas
ficam em outras páginas, e cada item tem links para elas.
:::

## Primeiro, veja o que está rodando {#first-see-what-is-running}

No banco de papel, você passaria pelas mesas e veria qual está vazia. Aqui as mesas são programas. Abra o painel do
Aspire. A primeira página lista todos eles, e o ponto colorido em cada linha é o estado. Pare o mouse sobre um ponto para
ler o nome do estado:

| Recurso | Estado normal |
|---|---|
| `eventstore` | Running |
| `credit-check`, `decision-engine`, `underwriting-webapp` | Running |
| `automated-applicants` | Finished, alguns segundos depois do início |

O `automated-applicants` deve mesmo terminar. Ele envia quatro pedidos e sai. Para qualquer outro recurso que não esteja
rodando, abra o log dele no painel e procure o último erro.

## Iniciando o exemplo {#starting-the-sample}

### O Docker não está rodando {#docker-is-not-running}

- **Sintoma.** O `eventstore` não inicia, e os quatro programas ficam esperando.
- **Causa.** O KurrentDB, o banco de dados que guarda os eventos, roda num contêiner do
  [Docker](https://docs.docker.com/). O AppHost, o programa que inicia tudo, segura os outros quatro até o KurrentDB
  estar saudável.
- **Correção.** Inicie o Docker e espere até `docker info` responder sem erro. Depois inicie o exemplo de novo. Se havia
  pedidos que você quer manter, leia antes [Os pedidos sumiram](#the-applications-are-gone).

### Uma porta já está em uso {#a-port-is-already-in-use}

- **Sintoma.** O `eventstore` ou um dos programas não inicia, com um erro dizendo que um endereço ou uma porta já está
  em uso.
- **Causa.** Só um programa pode escutar numa porta. O KurrentDB usa a `32113`, a aplicação web a `7061` e a `5285`, o
  Credit Check a `5286` e o Decision Engine a `5287`. Muitas vezes a porta está com uma segunda cópia deste exemplo.
- **Correção.** Pare a outra cópia, por exemplo com `aspire stop`, e inicie de novo. [Portas](/pt-BR/reference/ports)
  lista todas.

### O build diz que não consegue usar o .NET 11 {#the-build-says-it-cannot-target-net-11}

- **Sintoma.** O `dotnet` para com um erro dizendo que o SDK atual não oferece suporte ao .NET 11.0.
- **Causa.** Todos os projetos da solução usam `net11.0`, e o seu [SDK](https://dotnet.microsoft.com/download) mais novo
  é mais antigo.
- **Correção.** Instale o SDK do .NET 11. `dotnet --list-sdks` mostra o que você tem.

### O navegador avisa sobre o certificado {#the-browser-warns-about-the-certificate}

- **Sintoma.** O navegador diz que a conexão com `https://localhost:7061` não é particular.
- **Causa.** A aplicação web usa o certificado de desenvolvimento do .NET, e o seu computador ainda não confia nele.
- **Correção.** Rode `dotnet dev-certs https --trust` uma vez e reinicie o navegador.

### Um worker registra "Failed to list subscriptions" no primeiro início {#a-worker-logs-failed-to-list-subscriptions-on-the-first-start}

- **Sintoma.** O Credit Check ou o Decision Engine registra um aviso com um erro longo logo depois do primeiro início.
- **Causa.** O worker pergunta ao KurrentDB quais grupos de assinatura existem. Num banco vazio não há nenhum, e o
  KurrentDB responde com um erro em vez de uma lista vazia.
- **Correção.** Não precisa fazer nada. As linhas seguintes devem dizer "Creating subscription for" e "Subscribed to".
  Se elas não aparecem, leia o erro que vem depois.

## Na página Applications {#on-the-applications-page}

### Todo pedido novo fica em Submitted {#every-new-application-stays-on-submitted}

- **Sintoma.** Pedidos novos aparecem, mas nenhum recebe um score.
- **Causa.** O Credit Check está parado, ou está rodando mas a assinatura dele terminou. O segundo caso acontece depois
  que o KurrentDB foi parado ou reiniciado. O log dele tem então uma linha que começa com "Subscription Dropped for", e
  nada depois dela. O recurso continua aparecendo como Running.
- **Correção.** Reinicie o `credit-check` pelo painel, e o `decision-engine` também, já que aconteceu o mesmo com ele.
  [O que acontece quando uma parte falha](/pt-BR/operations/failures) explica por que eles não se reconectam.

Se os pedidos recebem um score mas ficam em **Credit checked**, o mesmo vale só para o Decision Engine.

### Um pedido está preso, os outros passam {#one-application-is-stuck-others-go-through}

- **Sintoma.** Um pedido fica em **Submitted** ou **Credit checked** enquanto outros mais novos recebem uma decisão.
- **Causa.** O evento dele foi [estacionado](/pt-BR/operations/parked-events), ou seja, posto de lado depois de um erro.
  Ou ele chegou antes de o worker criar o seu grupo de assinatura, o que pode acontecer com o primeiro pedido num banco
  vazio.
- **Correção.** Procure um evento estacionado e reenvie. Se não há nenhum, o evento nunca foi entregue e não há o que
  reenviar. Clique em **Simulate application** para ter um pedido novo.

### A página diz "Waiting for the read model" {#the-page-says-waiting-for-the-read-model}

- **Sintoma.** No lugar da lista você vê "Waiting for the read model…" com "Read model is still loading" embaixo.
- **Causa.** A aplicação web refaz a lista a partir de todos os eventos quando inicia, e ainda não terminou. Com um
  banco pequeno isso leva um instante. Se não termina, a aplicação web não consegue ler do KurrentDB.
- **Correção.** Verifique se o `eventstore` está rodando. Se o contêiner dele está parado,
  [inicie-o com o Docker](/pt-BR/operations/failures#kurrentdb-stops). A aplicação web tenta de novo a cada dois segundos
  e a página a cada três, então nenhuma das duas precisa de um reinício.

### "The server answered 500." {#the-server-answered-500}

- **Sintoma.** A mensagem aparece ao lado de **Simulate application** ou acima do formulário de decisão.
- **Causa.** A aplicação web não conseguiu gravar no KurrentDB. A lista ainda aparece, porque está na memória dela.
- **Correção.** Inicie o contêiner do KurrentDB com `docker start` e depois reinicie os dois workers.
  [O KurrentDB para](/pt-BR/operations/failures#kurrentdb-stops) tem os comandos. Não inicie o `eventstore` pelo painel,
  porque isso dá a você um banco de dados novo e vazio.

### "Could not reach the web app." {#could-not-reach-the-web-app}

- **Sintoma.** Esta mensagem, e um selo que diz **Reconnecting…** ou **Offline**.
- **Causa.** A aplicação web está parada ou reiniciando.
- **Correção.** Inicie o `underwriting-webapp`. A página se reconecta sozinha e carrega a lista atual.

### Uma decisão é recusada {#a-decision-is-refused}

- **Sintoma.** "This application is no longer waiting for manual review." ou "This application changed while you were
  deciding. Refresh and try again."
- **Causa.** Outra pessoa decidiu primeiro, talvez você mesmo em outra aba. A aplicação web só grava uma decisão se o
  pedido ainda está na versão que ela viu por último.
- **Correção.** Olhe o pedido de novo. A página já carregou o estado novo dele.

::: details Mais fundo: a segunda mensagem volta toda vez
Se ela volta a cada tentativa e a linha do tempo do pedido não muda, a aplicação web está atrasada em relação ao banco
para sempre. Isso acontece quando o stream tem um evento que ela não conseguiu ler ou não conhece. Ela pulou o evento,
então continua esperando uma versão mais antiga. O log dela tem um aviso que começa com "Skipping event", ou nada, se o
evento foi lido mas não tem regra no código. [Mudar eventos](/pt-BR/beyond/changing-events) explica como se chega aí e
como evitar.
:::

### Nada precisa de análise manual {#nothing-ever-needs-a-review}

- **Sintoma.** Os pedidos são aprovados ou negados, e o filtro **Needs review** continua vazio.
- **Causa.** Acaso. O score é um número sorteado de 1 a 9, e só 5 e 6 vão para uma pessoa. São dois em nove.
- **Correção.** Clique em **Simulate application** mais algumas vezes.

### Os pedidos sumiram {#the-applications-are-gone}

- **Sintoma.** A lista está vazia ou tem só os quatro pedidos mais novos.
- **Causa.** O contêiner do KurrentDB foi removido ou substituído, e os eventos estavam dentro dele. O Aspire substitui um
  contêiner que encontra parado, por exemplo depois que você reiniciou o computador ou o Docker, ou parou e iniciou o
  `eventstore` no painel. Ele também o substitui quando as configurações mudam, por exemplo depois de uma atualização
  dos pacotes do Aspire.
- **Correção.** Não dá para trazê-los de volta. Da próxima vez, rode `docker start` no contêiner antigo antes de iniciar o
  exemplo. [Apague os dados](/pt-BR/operations/reset#you-may-lose-the-data-without-asking) mostra isso e como guardar os
  dados por mais tempo.

### Pedidos antigos continuam na lista depois de apagar os dados {#old-applications-are-still-listed-after-a-reset}

- **Sintoma.** Você removeu o contêiner do KurrentDB, mas a página mostra pedidos de antes.
- **Causa.** Uma página aberta só acrescenta e atualiza linhas. Se eles ainda estão lá depois de recarregar, a aplicação
  web nunca foi reiniciada e os guarda na memória.
- **Correção.** Recarregue a página. Se não bastar, reinicie o `underwriting-webapp`. Reinicie também os dois workers,
  porque as assinaturas deles terminaram com o contêiner antigo.

## Na página How it works {#on-the-how-it-works-page}

### Os pontos não se movem {#the-dots-do-not-move}

- **Sintoma.** A página abre, mas nada acontece.
- **Causa.** Ela só mostra eventos que chegam enquanto está aberta. Eventos antigos não são repetidos.
- **Correção.** Clique em **Simulate application** no alto da página. Se em vez disso aparece uma mensagem ao lado do
  botão, procure-a em [Na página Applications](#on-the-applications-page).

### A visão 3D não abre {#the-3d-view-does-not-open}

- **Sintoma.** "The 3D view needs WebGL, which this browser could not start. Showing the 2D view instead."
- **Causa.** A visão 3D desenha com [WebGL](https://developer.mozilla.org/docs/Web/API/WebGL_API), e o navegador está
  com ele desligado ou não consegue usar a placa de vídeo.
- **Correção.** Ligue a aceleração de hardware nas configurações do navegador, ou fique com a visão 2D. As duas mostram
  os mesmos passos.

## Nos logs {#in-the-logs}

### "Subscription Dropped" enquanto o exemplo está parando {#subscription-dropped-while-the-sample-is-stopping}

- **Sintoma.** Um worker registra isso no nível Error bem quando você para o AppHost.
- **Causa.** Parar um worker encerra a assinatura dele, e o mesmo método registra todo encerramento como erro.
- **Correção.** Não precisa fazer nada. A linha só importa quando o worker continua rodando depois dela.

### "Failed to check credit" ou "Failed to decide" {#failed-to-check-credit-or-failed-to-decide}

- **Sintoma.** Um worker registra uma dessas linhas com um erro.
- **Causa.** O worker não conseguiu gravar o resultado e estacionou o evento. Se o erro é sobre uma versão esperada
  errada, o pedido já tinha o próximo evento e a entrega era uma duplicata.
- **Correção.** Siga [Eventos estacionados](/pt-BR/operations/parked-events). Uma duplicata não precisa de nada.

<div class="deeper">

**Para ir mais fundo:** [Olhe por dentro](/pt-BR/run/look-inside) mostra onde ler os eventos, os grupos de assinatura e
os logs, e [Quebre você mesmo](/pt-BR/run/break-it) deixa você causar vários desses problemas de propósito.

</div>
