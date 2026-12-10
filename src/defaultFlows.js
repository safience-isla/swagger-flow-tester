// 기본 제공 플로우 (컴팩트 포맷). 앱 첫 로드 시 저장된 플로우에 자동 시드되고,
// 가져오기 모달의 '기본 플로우' 프리셋 버튼으로도 불러올 수 있다.
//   save : 이 스텝 응답값을 변수로 저장  ($.row._id → 응답은 ObjectResponse 로 {row} 래핑됨)
//   bind : 이전 스텝 변수값을 이 스텝 파라미터에 자동 연결
//
// 소셜 가입/로그인/연동/탈퇴/해제는 서버가 OAuth redirect-callback 을 소유하므로 플로우로
// 자동화 불가 → 좌측 '소셜 로그인' 탭(SocialLoginPage)에서 실 OAuth 로 테스트한다.
//
// **앱(고객) 플로우만 둔다.** BOS 는 Swagger/Postman 으로 본다 — 여기서 관리자 토큰을
// 섞으면 전역 Authorization 이 앱 토큰과 엎치락뒤치락해 원인 모를 401 이 난다.
// BOS 선행작업이 필요한 플로우는 각 플로우 주석에 무엇을 미리 해둬야 하는지 적어 뒀다.
/**
 * 기본 플로우 정의 버전. 올리면 다음 로드 때 같은 이름의 저장본을 덮어쓴다.
 *
 * 플로우의 {{var}} 는 저장 시점에 {stepN.path} 로 굳는다. 정의를 고쳐도 이미 저장된
 * 플로우는 예전 형태 그대로라, 버전 없이는 고친 게 영영 반영되지 않는다
 * (실제로 반품/교환 플로우가 치환 안 된 채 계속 400 이 났다).
 * 사용자가 만든 플로우는 이름이 달라 영향받지 않는다.
 */
/**
 * 이름이 바뀐 기본 플로우의 옛 이름. 버전이 올라갈 때 이 이름의 저장본을 지운다 —
 * seedDefaultFlows 는 같은 이름만 덮어쓰므로, 안 지우면 같은 플로우가 옛 이름으로
 * 하나 더 남아 목록에서 어느 쪽이 최신인지 알 수 없게 된다.
 */
export const RETIRED_FLOW_NAMES = [
  '주문 — A) 3종 상품 + 쿠폰 체크아웃 (실 PG 대기)',
  '주문 — 담기→체크아웃 (결제 대기)',
  '쿠폰 — 코드 등록→담기→쿠폰 적용 체크아웃 (실 PG 대기)',
]

export const DEFAULT_FLOWS_VERSION = 13

export const DEFAULT_FLOWS = [
  {
    // 인증 필요 → '소셜 로그인' 탭에서 로그인해 accessToken 확보 후 전역 Authorization 세팅.
    label: '장바구니',
    data: {
      name: '장바구니 (로그인 후)',
      flow: [
        // 상품 목록 → 판매중(ON_SALE) 첫 상품의 _id 를 productId 로 저장 (배열 필터 바인딩)
        { api: '고객 상품 목록 조회', save: { productId: '$.rows[saleStatus=ON_SALE]._id' } },
        // 담기 → 응답 row.cartItemId 를 저장 (이후 수량변경/삭제에 사용)
        {
          api: '장바구니 담기',
          bind: { productId: '{{productId}}' },
          values: { quantity: 1 },
          save: { cartItemId: '$.row.cartItemId' },
        },
        { api: '장바구니 조회' },
        { api: '장바구니 수량 변경', bind: { cartItemId: '{{cartItemId}}' }, values: { quantity: 2 } },
        { api: '장바구니 개별 삭제', bind: { cartItemId: '{{cartItemId}}' } },
      ],
    },
  },
  // ── 회원번호(memberNo) 키 공유 테스트 ─────────────────────────────────────────
  // 공유는 '공유자 A'가 만들고 '수신자 B'가 수락하는 2인 시나리오다. 전역 Authorization 은
  // 소셜 로그인 1개뿐이라 한 플로우에 두 계정을 담을 수 없어 2개로 나눈다:
  //   1) 공유자 A 로그인 → '회원번호 공유 — 공유자(생성)' 실행
  //   2) 수신자 B 로그인 → '회원번호 공유 — 수신자(수락)' 실행
  {
    label: '회원번호 공유 — 공유자(생성)',
    data: {
      name: '회원번호 공유 — 공유자(생성)',
      flow: [
        // 공유자 A(차량 소유자)로 로그인한 상태에서 실행.
        // shareType/isRequireAccept 는 고정, carId 는 필수라 실행 시 입력창이 뜬다
        // → 그 창에서 carId·keyId·memberNo(수신자 회원번호)를 함께 입력한다.
        {
          api: '디지털 키 공유 생성',
          values: { shareType: 'MEMBER_NO', isRequireAccept: true, isRequireApproval: false },
        },
        // 생성 확인 — 내가 공유한 목록에 방금 건이 WAITING_ACCEPT 로 떠야 함
        { api: '내가 공유한 키 공유 목록 조회' },
      ],
    },
  },
  {
    label: '회원번호 공유 — 수신자(수락)',
    data: {
      name: '회원번호 공유 — 수신자(수락)',
      flow: [
        // 수신자 B로 로그인한 상태에서 실행.
        // 받은 목록에서 수락 대기(WAITING_ACCEPT) 건의 keyShareId 를 뽑아 (배열 필터 바인딩)
        { api: '내가 받은 키 공유 목록 조회', save: { keyShareId: '$.row[status=WAITING_ACCEPT]._id' } },
        // 그 keyShareId 로 수락 → SHARED 로 전환
        { api: '공유 수락 (수신자)', bind: { keyShareId: '{{keyShareId}}' } },
      ],
    },
  },
  // ── 차량 등록 → 디지털 키 등록 → 공유 (순서대로 실행) ─────────────────────────
  // 로그인 상태에서 실행. 1 → 2 → 3 순으로 돌리면 등록·키·공유가 이어진다.
  {
    // 마스터차량 옵션(브랜드→모델→연식→색상variant)을 단계별로 조회해 첫 옵션을 자동 선택 → 차량 등록.
    // 옵션 응답은 envelope 없이 { selected, availableOptions } 원형. 등록 스텝에서 vehicleNumber 입력창이 뜬다.
    label: '차량 등록',
    data: {
      name: '차량 등록',
      flow: [
        { api: '통합 차량 옵션 조회 API', save: { brandId: '$.availableOptions.brands.0._id' } },
        { api: '통합 차량 옵션 조회 API', bind: { brandId: '{{brandId}}' }, save: { modelId: '$.availableOptions.models.0.modelId' } },
        { api: '통합 차량 옵션 조회 API', bind: { brandId: '{{brandId}}', modelId: '{{modelId}}' }, save: { yearId: '$.availableOptions.years.0._id' } },
        { api: '통합 차량 옵션 조회 API', bind: { brandId: '{{brandId}}', modelId: '{{modelId}}', yearId: '{{yearId}}' }, save: { carVariantId: '$.availableOptions.colors.0.variantId' } },
        // carVariantId 자동 바인딩. vehicleNumber(필수)는 비어 있어 실행 중 입력창이 뜬다.
        { api: '차량 등록', bind: { carVariantId: '{{carVariantId}}' }, save: { carId: '$.row._id' } },
      ],
    },
  },
  {
    // 내 차량 목록에서 첫 차량을 골라 그 carId 로 디지털 키 등록. deviceNumber(MAC, 필수)는 실행 중 입력.
    label: '디지털 키 등록',
    data: {
      name: '디지털 키 등록',
      flow: [
        { api: '차량 목록 조회', save: { carId: '$.rows.0._id' } },
        { api: '고객 디지털 키 등록', bind: { carId: '{{carId}}' } },
      ],
    },
  },
  {
    // 차량 목록에서 _id 선택 → 상세 조회로 digitalKey(keyId) 추출 → 회원번호 공유.
    // 공유 스텝은 shareType(필수)이 비어 있어 입력창이 뜨고 example 로 MEMBER_NO 가 채워짐 → memberNo(수신자)만 입력.
    label: '디지털키 공유',
    data: {
      name: '디지털키 공유',
      flow: [
        { api: '차량 목록 조회', save: { carId: '$.rows.0._id' } },
        { api: '차량 상세 조회', bind: { id: '{{carId}}' }, save: { keyId: '$.row.digitalKey.digitalKeyId' } },
        {
          api: '디지털 키 공유 생성',
          bind: { carId: '{{carId}}', keyId: '{{keyId}}' },
          values: { isRequireAccept: true, isRequireApproval: false },
        },
      ],
    },
  },
  // ── 앱: 주문/결제 ────────────────────────────────────────────────────────────
  // 체크아웃은 장바구니 내용을 그대로 주문으로 만든다(요청 본문에 items 없음).
  // 그래서 담기 → 체크아웃 순서가 필수다.
  // 결제는 실 PG(토스)로만 태운다. DEV- 접두 키로 PG 없이 승인하던 플로우는 제거했다 —
  // 자동 승인이 실결제로 태울 주문을 먼저 먹어버려서, 정작 실결제 검증이 안 됐다.
  //
  // 구매확정은 여기 없다. 배송완료(shippingState=DELIVERED) 라인만 확정할 수 있는데
  // 결제 직후는 상품준비중이고, 배송완료로 넘기는 건 BOS(관리자 인증) 몫이라
  // 앱 플로우 안에서 이어붙일 수 없다. 아래 '구매확정' 플로우를 따로 쓴다.
  // QA 주문 케이스 A. 세 건이 한 세트다:
  //   A 쿠폰 O + 3종 → 이 플로우
  //   B 쿠폰 X + 1종 → '주문케이스 — B) 쿠폰 X + 상품 1종'
  //   C 쿠폰 O + 1종 → '주문케이스 — C) 쿠폰 O + 상품 1종'
  // C 의 목적인 쿠폰 단독 취소는 BOS 기능이라 앱 플로우에 못 넣는다 — 주문을 만든 뒤
  // BOS 주문 상세에서 [쿠폰 취소] 를 누른다.
  //
  // 쿠폰이 배송비까지 먹어 0원이 되는 케이스는 만들 수 없다. 할인 후 결제금액이
  // 100원 미만이면 서버가 쿠폰을 사용가능 목록에서 빼고 체크아웃에서도 거부한다
  // (2026-09-01 결정 · coupon-discount.util.ts MIN_PAYMENT_AMOUNT).
  //
  // 복수 상품 + 쿠폰 조합. 한 건짜리로는 안 드러나는 것들을 여기서 본다 —
  // 상품금액 합산, 무료배송 임계(2만원) 판정, 할인이 라인 하나가 아니라 주문 전체에
  // 붙는지, 그리고 결제창 금액이 그 합계와 맞는지.
  //
  // 상품은 ON_SALE 세 건을 목록에서 각각 집는다(#0·#1·#2). 인덱스(rows.0)로 집으면
  // 목록이 createdAt DESC 라 판매종료 상품이 새로 생기는 순간 깨진다.
  // 세 건의 단가가 서로 다른 것이 테스트 의도라, 돌린 뒤 주문 상세의 items 단가가
  // 실제로 다른지 한 번 보고 같으면 BOS 에서 상품 가격을 손본다.
  //
  // 실 토스로 태우는 경로 — 체크아웃까지만 하고 결제 대기로 멈춘다.
  //   1) 이 플로우 실행 → 쿠폰이 적용된 3종 주문이 하나 생긴다
  //   2) /flow-tester/toss-test.html 에서 [불러오기] → 위젯 → 실제 결제 → 승인
  //
  // 쿠폰 코드는 비워둔다 — BOS 발급쿠폰 목록에서 미배정 코드를 복사해 실행 중에 넣는다.
  // 한 번 쓴 코드는 재사용 불가라 회차마다 새 코드가 필요하다.
  {
    label: '주문케이스 — A) 쿠폰 O + 상품 3종',
    data: {
      name: '주문케이스 — A) 쿠폰 O + 상품 3종',
      flow: [
        { api: '쿠폰 코드 등록' },
        // 이전 회차에서 결제까지 안 간 잔여 항목이 남아 있으면 3종이 아니게 된다.
        // 결제 승인이 장바구니를 비우므로, 멈추는 플로우인 이쪽이 먼저 비운다.
        { api: '장바구니 전체 삭제' },
        {
          api: '고객 상품 목록 조회',
          save: {
            productId1: '$.rows[saleStatus=ON_SALE#0]._id',
            productId2: '$.rows[saleStatus=ON_SALE#1]._id',
            productId3: '$.rows[saleStatus=ON_SALE#2]._id',
          },
        },
        { api: '장바구니 담기', bind: { productId: '{{productId1}}' }, values: { quantity: 1 } },
        { api: '장바구니 담기', bind: { productId: '{{productId2}}' }, values: { quantity: 1 } },
        { api: '장바구니 담기', bind: { productId: '{{productId3}}' }, values: { quantity: 1 } },
        // 3종이 다 들어갔는지 여기서 눈으로 확인한다. 2건이면 위 목록에 ON_SALE 이
        // 세 건 미만이라는 뜻이라 뒤 스텝이 productId 미치환으로 400 이 난다.
        { api: '장바구니 조회' },
        // 서버가 장바구니를 직접 읽어 금액을 잡는다 — 담기가 반드시 앞에 와야 한다.
        {
          api: '주문서 사용가능 쿠폰',
          save: {
            issuedCouponId: '$.rows.0.issuedCouponId',
            expectedPayment: '$.rows.0.totalPaymentAmount',
          },
        },
        {
          api: '체크아웃 (주문 생성)',
          bind: { issuedCouponId: '{{issuedCouponId}}' },
          values: {
            orderer: { name: '홍길동', phone: '01012345678' },
            shippingAddress: {
              recipientName: '홍길동',
              recipientPhone: '01012345678',
              address: '서울시 강남구 테헤란로 1',
              zipCode: '06000',
              request: '부재시 문앞',
            },
          },
          // amount 가 위 expectedPayment 와 같아야 한다. 토스 위젯에 뜨는 금액도 이 값이다.
          save: { orderId: '$.row.orderId', amount: '$.row.amount' },
        },
        // items 3줄 + couponDiscount + deliveryFee 를 확인한다. 여기서 멈춘다.
        { api: '주문 상세', bind: { orderId: '{{orderId}}' } },
      ],
    },
  },
  // 주문서 결제금액 계산(quote) — 주문·재고·쿠폰 선점 없이 금액만 본다.
  // 쿠폰 할인이 상품금액을 넘으면 배송비에서 마저 빠진다(C028). 이걸 보려면
  // 상품금액 < 쿠폰액 < 상품금액+배송비 가 되게 2만원 미만 상품과 정액 쿠폰을 고른다.
  // 쿠폰 코드는 실행 중 입력. 이미 쿠폰함에 있으면 등록 스텝은 409 로 넘어가도 된다.
  {
    label: '주문서 — 결제금액 계산 (장바구니 + 쿠폰)',
    data: {
      name: '주문서 — 결제금액 계산 (장바구니 + 쿠폰)',
      flow: [
        { api: '쿠폰 코드 등록' },
        { api: '장바구니 전체 삭제' },
        { api: '고객 상품 목록 조회', save: { productId: '$.rows[saleStatus=ON_SALE]._id' } },
        { api: '장바구니 담기', bind: { productId: '{{productId}}' }, values: { quantity: 1 } },
        // 쿠폰 없이 — deliveryFee·totalPaymentAmount 기준값
        { api: '주문서 결제금액 계산' },
        {
          api: '주문서 사용가능 쿠폰',
          save: { issuedCouponId: '$.rows.0.issuedCouponId', expectedPayment: '$.rows.0.totalPaymentAmount' },
        },
        // 쿠폰 적용 — totalPaymentAmount 가 위 expectedPayment 와 같아야 한다
        { api: '주문서 결제금액 계산', bind: { issuedCouponId: '{{issuedCouponId}}' } },
      ],
    },
  },
  {
    // 바로구매 — 장바구니를 건드리지 않고 items 로만 계산한다.
    label: '주문서 — 결제금액 계산 (바로구매 + 쿠폰)',
    data: {
      name: '주문서 — 결제금액 계산 (바로구매 + 쿠폰)',
      flow: [
        { api: '고객 상품 목록 조회', save: { productId: '$.rows[saleStatus=ON_SALE]._id' } },
        {
          api: '주문서 사용가능 쿠폰',
          values: { items: '{{productId}}:1' },
          save: { issuedCouponId: '$.rows.0.issuedCouponId', expectedPayment: '$.rows.0.totalPaymentAmount' },
        },
        { api: '주문서 결제금액 계산', values: { items: [{ productId: '{{productId}}', quantity: 1 }] } },
        {
          api: '주문서 결제금액 계산',
          bind: { issuedCouponId: '{{issuedCouponId}}' },
          values: { items: [{ productId: '{{productId}}', quantity: 1 }] },
        },
      ],
    },
  },
  {
    // 실결제 테스트의 출발점 — 결제를 하지 않고 '결제 대기' 주문만 남긴다.
    // 이걸 돌린 뒤 /flow-tester/toss-test.html 에서 '미결제 주문 불러오기' 를 누르거나,
    // 아래 '실 PG 결제승인' 플로우로 이어간다.
    label: '주문케이스 — B) 쿠폰 X + 상품 1종',
    data: {
      name: '주문케이스 — B) 쿠폰 X + 상품 1종',
      flow: [
        // 체크아웃은 장바구니 전체를 주문으로 만든다. 이전 회차가 결제까지 안 갔으면
        // 그 항목이 남아 '단일 상품' 이 아니게 된다 — 비우고 시작한다.
        { api: '장바구니 전체 삭제' },
        { api: '고객 상품 목록 조회', save: { productId: '$.rows[saleStatus=ON_SALE]._id' } },
        { api: '장바구니 담기', bind: { productId: '{{productId}}' }, values: { quantity: 1 } },
        {
          api: '체크아웃 (주문 생성)',
          values: {
            orderer: { name: '홍길동', phone: '01012345678' },
            shippingAddress: {
              recipientName: '홍길동',
              recipientPhone: '01012345678',
              address: '서울시 강남구 테헤란로 1',
              zipCode: '06000',
              request: '부재시 문앞',
            },
          },
          save: { orderId: '$.row.orderId', amount: '$.row.amount' },
        },
        { api: '주문 상세', bind: { orderId: '{{orderId}}' } },
      ],
    },
  },
  // 실 토스로 태우는 경로. 체크아웃까지만 하고 **결제 대기 상태로 멈춘다**.
  //
  //   1) 이 플로우 실행 → 쿠폰이 적용된 ORDER_RECEIVED 주문이 하나 생긴다
  //   2) /flow-tester/toss-test.html 에서 [불러오기] → 위젯 → 실제 결제
  //      위젯 금액은 주문의 totalPaymentAmount(= 할인 후)라, "결제창 금액 = DB 금액 =
  //      PG 검증 금액" 이 실제로 맞는지 여기서 처음 확인된다
  //   3) 돌아온 paymentKey 로 승인까지 그 화면에서 끝난다
  //   4) 사용 확정을 보려면 '쿠폰 — 코드 등록→쿠폰함 확인' 의 쿠폰함을 USED 탭으로 본다
  //
  // ⚠️ 할인 후 금액이 100원 미만이면 서버가 막는다(토스 카드 최소금액). 5,000원짜리
  // 테스트 쿠폰이면 장바구니가 5,100원 이상이어야 한다.
  {
    label: '주문케이스 — C) 쿠폰 O + 상품 1종',
    data: {
      name: '주문케이스 — C) 쿠폰 O + 상품 1종',
      flow: [
        // code 는 비워둔다 — 실행 중 입력창에 붙여넣는다.
        { api: '쿠폰 코드 등록' },
        // 체크아웃은 장바구니 전체를 주문으로 만든다. 이전 회차가 결제까지 안 갔으면
        // 그 항목이 남아 '단일 상품' 이 아니게 된다 — 비우고 시작한다.
        { api: '장바구니 전체 삭제' },
        {
          api: '고객 상품 목록 조회',
          save: { productId: '$.rows[saleStatus=ON_SALE]._id' },
        },
        { api: '장바구니 담기', bind: { productId: '{{productId}}' }, values: { quantity: 1 } },
        {
          api: '주문서 사용가능 쿠폰',
          save: {
            issuedCouponId: '$.rows.0.issuedCouponId',
            expectedPayment: '$.rows.0.totalPaymentAmount',
          },
        },
        {
          api: '체크아웃 (주문 생성)',
          bind: { issuedCouponId: '{{issuedCouponId}}' },
          values: {
            orderer: { name: '홍길동', phone: '01012345678' },
            shippingAddress: {
              recipientName: '홍길동',
              recipientPhone: '01012345678',
              address: '서울시 강남구 테헤란로 1',
              zipCode: '06000',
              request: '부재시 문앞',
            },
          },
          // amount 가 위 expectedPayment 와 같아야 한다. 토스 위젯에 뜨는 금액도 이 값이다.
          save: { orderId: '$.row.orderId', amount: '$.row.amount' },
        },
        // 여기서 멈춘다. 결제는 toss-test.html 에서.
        { api: '주문 상세', bind: { orderId: '{{orderId}}' } },
      ],
    },
  },
  {
    // 실 PG(토스) 로 태울 때 쓰는 플로우. DEV- 우회가 아니라 진짜 승인이다.
    //
    // paymentKey 는 결제창에서 사람이 카드를 넣어야 발급되므로 자동화가 못 만든다.
    // 게다가 토스는 paymentKey+orderId+amount 를 묶어 검증해서, 미리 받아둔 키를
    // 새 주문에 쓸 수 없다. 그래서 순서가 이렇게 된다:
    //   1) '주문케이스 — B) 쿠폰 X + 상품 1종' 로 주문을 만들고 orderId/amount 를 확인
    //   2) 결제위젯을 그 orderId/amount 로 열어 결제 → 리다이렉트 URL 에서 paymentKey 획득
    //   3) 이 플로우를 돌리면서 결제 승인 스텝의 paymentKey 에 그 값을 붙여넣는다
    // amount 는 목록에서 집어오므로 손댈 필요 없다.
    label: '주문 — 실 PG 결제승인 (paymentKey 수동)',
    data: {
      name: '주문 — 실 PG 결제승인 (paymentKey 수동)',
      flow: [
        {
          api: '내 주문 목록',
          save: { orderId: '$.rows.0.orderId', amount: '$.rows.0.totalPaymentAmount' },
        },
        // paymentKey 는 일부러 비워둔다 — 실행 중 입력창에 붙여넣는다.
        { api: '결제 승인', bind: { orderId: '{{orderId}}', amount: '{{amount}}' } },
        { api: '주문 상세', bind: { orderId: '{{orderId}}' } },
      ],
    },
  },
  {
    // 선행조건: BOS 에서 해당 주문상품을 배송완료로 바꿔둬야 한다.
    // (관리자 > 주문 상세 > 상태값 변경 > 배송상태 = 배송완료)
    // 확정 대상이 없으면 ORDER_NOT_CONFIRMABLE 로 떨어진다.
    label: '주문 — 구매확정',
    data: {
      name: '주문 — 구매확정',
      flow: [
        { api: '내 주문 목록', save: { orderId: '$.rows.0.orderId' } },
        { api: '주문 상세', bind: { orderId: '{{orderId}}' } },
        // orderItemIds 를 비우면 확정 가능한 전체 라인
        { api: '구매확정', bind: { orderId: '{{orderId}}' } },
      ],
    },
  },
  {
    label: '주문 — 배송 전 취소',
    data: {
      name: '주문 — 배송 전 취소',
      flow: [
        { api: '내 주문 목록', save: { orderId: '$.rows.0.orderId' } },
        { api: '배송 전 취소', bind: { orderId: '{{orderId}}' }, values: { reason: '단순 변심' } },
        { api: '주문 상세', bind: { orderId: '{{orderId}}' } },
      ],
    },
  },
  {
    // 배송완료(DELIVERED) 라인만 신청 가능하다.
    // 주문 상세의 items[0].orderItemId 를 그대로 신청에 넘긴다.
    label: '주문 — 반품/교환 신청→취소',
    data: {
      name: '주문 — 반품/교환 신청→취소',
      flow: [
        { api: '내 주문 목록', save: { orderId: '$.rows.0.orderId' } },
        { api: '주문 상세', bind: { orderId: '{{orderId}}' }, save: { orderItemId: '$.row.items.0.orderItemId' } },
        {
          api: '반품/교환 신청',
          bind: { orderId: '{{orderId}}' },
          values: {
            resolutionType: 'RETURN',
            reasonCode: 'DAMAGED',
            reasonText: '파손되어 도착',
            items: [{ orderItemId: '{{orderItemId}}', quantity: 1 }],
          },
          // 응답은 claimIds(배열) 이다
          save: { claimId: '$.row.claimIds.0' },
        },
        { api: '반품/교환 요청취소', bind: { orderId: '{{orderId}}', claimId: '{{claimId}}' } },
      ],
    },
  },
  {
    // 반품 택배비(정책 C67)는 고객 부담이라 환불액에서 먼저 빠진다.
    // orderItemIds = 반품 대상. 여기서는 라인 하나를 반품 대상으로 넣는다.
    // reasonCode 를 DEFECTIVE 로 바꾸면 판매자 귀책이라 claimShippingFee 가 0 이 된다.
    label: '주문 — 반품 택배비 확인 (환불 차감)',
    data: {
      name: '주문 — 반품 택배비 확인 (환불 차감)',
      flow: [
        { api: '내 주문 목록', save: { orderId: '$.rows.0.orderId' } },
        {
          api: '주문 상세',
          bind: { orderId: '{{orderId}}' },
          save: { orderItemId: '$.row.items.0.orderItemId' },
        },
        {
          api: '추가결제 금액 확인',
          bind: { orderId: '{{orderId}}' },
          // ETC(기타)만 고객 부담 — 무료배송 주문이면 6,000원, 유상배송이면 3,000원.
          values: { orderItemIds: ['{{orderItemId}}'], reasonCode: 'ETC' },
          save: { claimShippingFee: '$.row.claimShippingFee', cardRefund: '$.row.cardRefund' },
        },
      ],
    },
  },
  // ── 반품·교환 추가결제 (추가결제가 끝나야 신청 접수) ──────────────────────────
  // 금액 확인 → (DEV- 키로 결제 대체) → 신청에 additionalPayment 로 함께 보낸다.
  // dev 시드: 내 주문 목록 최신순 rows.0=C(쿠폰 15,000) · rows.1=B(유상배송) · rows.2=A(무료배송).
  // 한 번 신청한 라인은 다시 신청할 수 없다 — 다시 하려면 시드를 새로 넣는다.
  {
    // A(무료배송) 교환 · 고객귀책(ETC) → 왕복 6,000원.
    label: '주문 — 교환 택배비 추가결제',
    data: {
      name: '주문 — 교환 택배비 추가결제',
      flow: [
        { api: '내 주문 목록', save: { orderId: '$.rows.2.orderId' } },
        { api: '주문 상세', bind: { orderId: '{{orderId}}' }, save: { orderItemId: '$.row.items.0.orderItemId' } },
        {
          api: '추가결제 금액 확인',
          bind: { orderId: '{{orderId}}' },
          values: { resolutionType: 'EXCHANGE', reasonCode: 'ETC', items: [{ orderItemId: '{{orderItemId}}', quantity: 1 }] },
          save: { additionalCharge: '$.row.additionalCharge' },
        },
        {
          api: '반품/교환 신청',
          bind: { orderId: '{{orderId}}' },
          values: {
            resolutionType: 'EXCHANGE',
            reasonCode: 'ETC',
            reasonText: '색상 변경 원함',
            items: [{ orderItemId: '{{orderItemId}}', quantity: 1 }],
            additionalPayment: { paymentKey: 'DEV-{{orderId}}-EXC', amount: '{{additionalCharge}}' },
          },
        },
        // 결제 이력에 ADDITIONAL 6,000 이 신청 라인과 함께 남았는지 확인한다.
        { api: '주문 상세', bind: { orderId: '{{orderId}}' } },
      ],
    },
  },
  {
    // C(상품 24,300 · 쿠폰 15,000 · 카드 9,300) 오션블루 반품 → 유지 15,800 > 카드 9,300 → 쿠폰 차액 6,500원.
    label: '주문 — 반품 쿠폰 차액 추가결제',
    data: {
      name: '주문 — 반품 쿠폰 차액 추가결제',
      flow: [
        { api: '내 주문 목록', save: { orderId: '$.rows.0.orderId' } },
        { api: '주문 상세', bind: { orderId: '{{orderId}}' }, save: { orderItemId: '$.row.items.0.orderItemId' } },
        {
          api: '추가결제 금액 확인',
          bind: { orderId: '{{orderId}}' },
          values: { resolutionType: 'RETURN', reasonCode: 'DAMAGED', items: [{ orderItemId: '{{orderItemId}}', quantity: 1 }] },
          save: { additionalCharge: '$.row.additionalCharge' },
        },
        {
          api: '반품/교환 신청',
          bind: { orderId: '{{orderId}}' },
          values: {
            resolutionType: 'RETURN',
            reasonCode: 'DAMAGED',
            reasonText: '파손되어 도착',
            items: [{ orderItemId: '{{orderItemId}}', quantity: 1 }],
            additionalPayment: { paymentKey: 'DEV-{{orderId}}-RET', amount: '{{additionalCharge}}' },
          },
        },
        { api: '주문 상세', bind: { orderId: '{{orderId}}' } },
      ],
    },
  },
  {
    // B(유상배송) 교환 ETC → 3,000원인데 결제 없이 신청 → 마지막 스텝 400 이 정상.
    // 실행 후 '주문 상세' 를 따로 돌려 상태가 배송완료 그대로인지 본다.
    label: '주문 — 추가결제 없이 교환 신청 (400 확인)',
    data: {
      name: '주문 — 추가결제 없이 교환 신청 (400 확인)',
      flow: [
        { api: '내 주문 목록', save: { orderId: '$.rows.1.orderId' } },
        { api: '주문 상세', bind: { orderId: '{{orderId}}' }, save: { orderItemId: '$.row.items.0.orderItemId' } },
        {
          api: '추가결제 금액 확인',
          bind: { orderId: '{{orderId}}' },
          values: { resolutionType: 'EXCHANGE', reasonCode: 'ETC', items: [{ orderItemId: '{{orderItemId}}', quantity: 1 }] },
        },
        {
          api: '반품/교환 신청',
          bind: { orderId: '{{orderId}}' },
          values: {
            resolutionType: 'EXCHANGE',
            reasonCode: 'ETC',
            reasonText: '사이즈 교환',
            items: [{ orderItemId: '{{orderItemId}}', quantity: 1 }],
          },
        },
      ],
    },
  },
  {
    // code 는 일부러 비워둔다 — 위 플로우 결과에서 복사해 실행 중 입력창에 붙여넣는다.
    // 등록 직후 쿠폰함 AVAILABLE 에 떠야 정상이다.
    label: '쿠폰 — 코드 등록→쿠폰함 확인',
    data: {
      name: '쿠폰 — 코드 등록→쿠폰함 확인',
      flow: [
        { api: '쿠폰 코드 등록' },
        { api: '내 쿠폰함', values: { tab: 'AVAILABLE' } },
      ],
    },
  },
  // 핵심 플로우. BOS 없이 앱만으로 끝난다 — 쿠폰 코드를 실행 중에 손으로 넣는다.
  //
  // 코드는 BOS 발급쿠폰 목록(Swagger/Postman)에서 미배정 쿠폰의 code 를 복사해 온다.
  // **한 번 쓴 코드는 재사용할 수 없으므로 회차마다 새 코드가 필요하다.**
  //
  // 사용가능 조회는 파라미터가 없다 — 서버가 내 장바구니를 직접 읽어 금액을 잡는다.
  // 그래서 담기 스텝이 반드시 앞에 와야 하고, 여기서 나온 issuedCouponId 를
  // 체크아웃에 그대로 넘기면 선점까지 이어진다.
  {
    label: '쿠폰 — 코드 등록→담기→쿠폰 적용 결제',
    data: {
      name: '쿠폰 — 코드 등록→담기→쿠폰 적용 결제',
      flow: [
        // code 는 비워둔다 — 실행 중 입력창에 붙여넣는다.
        { api: '쿠폰 코드 등록' },
        // 체크아웃은 장바구니 전체를 주문으로 만든다. 이전 회차가 결제까지 안 갔으면
        // 그 항목이 남아 '단일 상품' 이 아니게 된다 — 비우고 시작한다.
        { api: '장바구니 전체 삭제' },
        {
          api: '고객 상품 목록 조회',
          save: { productId: '$.rows[saleStatus=ON_SALE]._id' },
        },
        { api: '장바구니 담기', bind: { productId: '{{productId}}' }, values: { quantity: 1 } },
        // 지금 장바구니에 실제로 적용 가능한 쿠폰만 내려온다. 비어 있으면
        // 최소구매가 미달이거나, 이미 선점됐거나, 적용 후 결제금액이 100원 미만이거나,
        // 쿠폰의 적용서비스가 전부 삭제된 것이다.
        {
          api: '주문서 사용가능 쿠폰',
          save: {
            issuedCouponId: '$.rows.0.issuedCouponId',
            expectedPayment: '$.rows.0.totalPaymentAmount',
          },
        },
        {
          api: '체크아웃 (주문 생성)',
          bind: { issuedCouponId: '{{issuedCouponId}}' },
          values: {
            orderer: { name: '홍길동', phone: '01012345678' },
            shippingAddress: {
              recipientName: '홍길동',
              recipientPhone: '01012345678',
              address: '서울시 강남구 테헤란로 1',
              zipCode: '06000',
              request: '부재시 문앞',
            },
          },
          // amount 가 위 expectedPayment 와 같아야 한다. 다르면 계산이 두 곳에서 갈린 것이다.
          save: { orderId: '$.row.orderId', amount: '$.row.amount' },
        },
        {
          api: '결제 승인',
          bind: { orderId: '{{orderId}}', amount: '{{amount}}' },
          values: { paymentKey: 'DEV-{{orderId}}' },
        },
        // couponDiscount 와 coupon 스냅샷(사용일시 포함)이 채워져 있어야 한다.
        { api: '주문 상세', bind: { orderId: '{{orderId}}' } },
        // 승인 시점에 사용 확정되므로 AVAILABLE 에서 빠지고 여기로 넘어와 있어야 한다.
        { api: '내 쿠폰함', values: { tab: 'USED_OR_EXPIRED' } },
      ],
    },
  },
  // ── 앱: 조회 전용 ────────────────────────────────────────────────────────────
  {
    label: '상품 탐색',
    data: {
      name: '상품 탐색 (카테고리→목록→상세)',
      flow: [
        { api: '고객 카테고리 조회', save: { categoryId: '$.rows.0._id' } },
        { api: '고객 상품 목록 조회', bind: { categoryId: '{{categoryId}}' }, save: { productId: '$.rows.0._id' } },
        { api: '고객 상품 상세 조회', bind: { productId: '{{productId}}' } },
      ],
    },
  },
  {
    // 인증 없이도 도는 앱 초기 로딩 묶음. 서버 기동/시드 확인용으로 가장 먼저 돌려보면 좋다.
    label: '앱 초기 로딩',
    data: {
      name: '앱 초기 로딩 (버전/공지/배너/이벤트/약관)',
      flow: [
        { api: '앱버전 리스트 조회' },
        { api: '고객 공지사항 조회' },
        { api: '고객 배너 조회', save: { bannerId: '$.rows.0._id' } },
        { api: '배너 조회수 증가', bind: { bannerId: '{{bannerId}}' } },
        { api: '고객 이벤트 조회' },
        { api: '고객 이용 약관 조회' },
      ],
    },
  },
  {
    // 로그인 상태에서 실행. 정보 변경/푸시 설정은 본문이 비어 있어 실행 중 입력창이 뜬다.
    label: '내 정보',
    data: {
      name: '내 정보 (세션→정보변경→푸시설정)',
      flow: [
        { api: '소비자 세션 조회' },
        { api: '소비자 정보 변경' },
        { api: '푸시 수신 상태 수정' },
        { api: '소비자 세션 조회' },
      ],
    },
  },
  // ── 구 브링앤티 회원 이관 ─────────────────────────────────────────────────
  // 이관은 "티켓 발급 → 소셜 가입에 티켓 첨부" 2단이고, 2단은 실 OAuth 라 플로우로
  // 자동화할 수 없다. 그래서 여기 있는 건 1단(티켓 발급)뿐이다:
  //   1) 아래 플로우를 실행해 ticket 을 받는다 (실행 중 입력창에 구서버 토큰을 넣는다)
  //      · Mock 환경(LEGACY_API_BASE_URL 미설정)은 'MIGRATE_' 로 시작하면 이관 대상이다
  //      · 경로 B(본인확인)는 NICE 표준창이라 브라우저가 필요하다 → /flow-tester/pass-test.html
  //   2) '소셜 로그인' 탭의 migrationTicket 칸에 그 값을 넣고 가입/로그인
  //   3) 착지 페이지에서 customer._id 가 구서버 _id 와 같으면 승계 성공
  //
  // ⚠️ 티켓은 10분·1회용이다. 발급하고 바로 2)로 넘어갈 것.
  // 대상이 아니어도 같은 모양의 티켓이 나온다(이관 대상인지 응답으로 알 수 없게 한 설계).
  // 그 티켓으로 가입하면 그냥 평소의 신규가입이 된다.
  {
    label: '이관 — 구서버 토큰으로 티켓 발급',
    data: {
      name: '이관 — 구서버 토큰으로 티켓 발급 (Mock: MIGRATE_ 접두사)',
      flow: [
        // legacyToken 은 비워 둔다 — 환경마다 값이 달라 실행 시 입력창에서 받는다.
        { api: '이전 서비스 토큰으로 준비', save: { migrationTicket: '$.row.ticket' } },
      ],
    },
  },
]
