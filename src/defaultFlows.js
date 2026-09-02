// 기본 제공 플로우 (컴팩트 포맷). 앱 첫 로드 시 저장된 플로우에 자동 시드되고,
// 가져오기 모달의 '기본 플로우' 프리셋 버튼으로도 불러올 수 있다.
//   save : 이 스텝 응답값을 변수로 저장  ($.row._id → 응답은 ObjectResponse 로 {row} 래핑됨)
//   bind : 이전 스텝 변수값을 이 스텝 파라미터에 자동 연결
//
// 소셜 가입/로그인/연동/탈퇴/해제는 서버가 OAuth redirect-callback 을 소유하므로 플로우로
// 자동화 불가 → 좌측 '소셜 로그인' 탭(SocialLoginPage)에서 실 OAuth 로 테스트한다.
/**
 * 기본 플로우 정의 버전. 올리면 다음 로드 때 같은 이름의 저장본을 덮어쓴다.
 *
 * 플로우의 {{var}} 는 저장 시점에 {stepN.path} 로 굳는다. 정의를 고쳐도 이미 저장된
 * 플로우는 예전 형태 그대로라, 버전 없이는 고친 게 영영 반영되지 않는다
 * (실제로 반품/교환 플로우가 치환 안 된 채 계속 400 이 났다).
 * 사용자가 만든 플로우는 이름이 달라 영향받지 않는다.
 */
export const DEFAULT_FLOWS_VERSION = 5

export const DEFAULT_FLOWS = [
  // ── BOS(관리자) ──────────────────────────────────────────────────────────────
  // 앱과 달리 BOS 는 로그인이 자동화된다 — dev 전용 서비스 계정 토큰 발급 API 가
  // 이메일/휴대폰 인증과 OTP 를 건너뛰고 accessToken 을 바로 준다(운영에서는 404).
  // 첫 스텝의 setAuth 로 BOS 모듈 전역 Authorization 이 세팅되므로, 이후 BOS 플로우는
  // 로그인 스텝 없이 바로 돌릴 수 있다.
  {
    label: 'BOS — 로그인(서비스 계정)',
    data: {
      name: 'BOS — 로그인(서비스 계정)',
      flow: [
        {
          api: '[DEV] 서비스 계정 토큰 발급 (자동화용, 운영 제거 대상)',
          setAuth: { Authorization: '$.row.accessToken' },
        },
      ],
    },
  },
  {
    label: 'BOS — 주문 목록→상세',
    data: {
      name: 'BOS — 주문 목록→상세',
      flow: [
        {
          api: '[DEV] 서비스 계정 토큰 발급 (자동화용, 운영 제거 대상)',
          setAuth: { Authorization: '$.row.accessToken' },
        },
        { api: 'BOS 주문 목록', save: { orderId: '$.rows.0.orderId' } },
        // 마스킹 해제로 원본 확인 — 개인정보 암복호가 정상인지 여기서 드러난다.
        {
          api: 'BOS 주문 상세',
          bind: { orderId: '{{orderId}}' },
          values: { maskSensitiveData: false },
        },
      ],
    },
  },
  {
    // 상태 상세 모달에 해당. statuses 로 여러 머신을 한 번에 바꾼다.
    // 배열 순서대로 검증되므로 화면 순서(주문→배송→반품)로 넣는다.
    label: 'BOS — 주문상품 상태 변경',
    data: {
      name: 'BOS — 주문상품 상태 변경',
      flow: [
        {
          api: '[DEV] 서비스 계정 토큰 발급 (자동화용, 운영 제거 대상)',
          setAuth: { Authorization: '$.row.accessToken' },
        },
        { api: 'BOS 주문 목록', save: { orderId: '$.rows.0.orderId' } },
        {
          api: 'BOS 주문 상세',
          bind: { orderId: '{{orderId}}' },
          save: { orderItemId: '$.row.items.0.orderItemId' },
        },
        {
          api: '주문상품 상태 변경',
          bind: { orderId: '{{orderId}}' },
          values: {
            orderItemIds: ['{{orderItemId}}'],
            statuses: [{ machine: 'SHIPPING', toValue: 'READY' }],
          },
        },
      ],
    },
  },
  {
    label: 'BOS — 관리자 메모 CRUD',
    data: {
      name: 'BOS — 관리자 메모 CRUD',
      flow: [
        {
          api: '[DEV] 서비스 계정 토큰 발급 (자동화용, 운영 제거 대상)',
          setAuth: { Authorization: '$.row.accessToken' },
        },
        { api: 'BOS 주문 목록', save: { orderId: '$.rows.0.orderId' } },
        {
          api: '관리자 메모 등록',
          bind: { orderId: '{{orderId}}' },
          values: { content: '플로우 테스트 메모' },
          save: { memoId: '$.row.memoId' },
        },
        {
          api: '관리자 메모 수정',
          bind: { orderId: '{{orderId}}', memoId: '{{memoId}}' },
          values: { content: '수정된 메모' },
        },
        { api: '관리자 메모 목록', bind: { orderId: '{{orderId}}' } },
        {
          api: '관리자 메모 삭제',
          bind: { orderId: '{{orderId}}', memoId: '{{memoId}}' },
        },
      ],
    },
  },
  {
    // 송장이 없으면 CJ 를 부르지 않고 사유를 돌려준다(정상). 송장은 배송 편집으로 넣는다.
    label: 'BOS — 배송 송장입력→상태갱신(CJ)',
    data: {
      name: 'BOS — 배송 송장입력→상태갱신(CJ)',
      flow: [
        {
          api: '[DEV] 서비스 계정 토큰 발급 (자동화용, 운영 제거 대상)',
          setAuth: { Authorization: '$.row.accessToken' },
        },
        { api: 'BOS 주문 목록', save: { orderId: '$.rows.0.orderId' } },
        {
          api: 'BOS 주문 상세',
          bind: { orderId: '{{orderId}}' },
          save: { deliveryId: '$.row.deliveries.0.deliveryId' },
        },
        {
          api: '배송/송장 편집',
          bind: { orderId: '{{orderId}}', deliveryId: '{{deliveryId}}' },
          values: { trackingNo: '000000000000' },
        },
        {
          api: '배송상태 즉시 갱신 (CJ 조회)',
          bind: { orderId: '{{orderId}}', deliveryId: '{{deliveryId}}' },
        },
      ],
    },
  },
  {
    label: 'BOS — 상품 목록→상세',
    data: {
      name: 'BOS — 상품 목록→상세',
      flow: [
        {
          api: '[DEV] 서비스 계정 토큰 발급 (자동화용, 운영 제거 대상)',
          setAuth: { Authorization: '$.row.accessToken' },
        },
        { api: '상품 목록 조회', save: { productId: '$.rows.0._id' } },
        { api: '상품 상세 조회', bind: { productId: '{{productId}}' } },
        { api: '카테고리 목록 조회' },
      ],
    },
  },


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
  // 토스 paymentKey 는 결제창에서만 나와 자동화가 못 태운다 → dev 는 'DEV-' 접두 키를
  // PG 호출 없이 승인한다(서버 DevPaymentClient, prod 에는 주입 안 됨).
  // 체크아웃이 준 orderId 를 그대로 결제에 넘기므로, 목록 첫 건을 집어오던 때와 달리
  // 방금 만든 주문을 확실히 결제한다.
  //
  // 구매확정은 여기 없다. 배송완료(shippingState=DELIVERED) 라인만 확정할 수 있는데
  // 결제 직후는 상품준비중이고, 배송완료로 넘기는 건 BOS(관리자 인증) 몫이라
  // 앱 플로우 안에서 이어붙일 수 없다. 아래 '구매확정' 플로우를 따로 쓴다.
  {
    // 토스 실결제 테스트용 — 결제를 하지 않고 '결제 대기' 주문만 남긴다.
    // 아래 '담기→체크아웃→결제' 는 DEV- 우회로 바로 결제해버려서 실결제로 태울 주문이 없다.
    // 이걸 돌린 뒤 /flow-tester/toss-test.html 에서 '미결제 주문 불러오기' 를 누르면 이어진다.
    label: '주문 — 담기→체크아웃 (결제 대기)',
    data: {
      name: '주문 — 담기→체크아웃 (결제 대기)',
      flow: [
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
  {
    label: '주문 — 담기→체크아웃→결제',
    data: {
      name: '주문 — 담기→체크아웃→결제',
      flow: [
        { api: '고객 상품 목록 조회', save: { productId: '$.rows[saleStatus=ON_SALE]._id' } },
        { api: '장바구니 담기', bind: { productId: '{{productId}}' }, values: { quantity: 1 } },
        { api: '장바구니 조회' },
        // orderer/shippingAddress 는 중첩 객체라 값을 미리 채워둔다. 주소만 바꿔 쓰면 된다.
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
        {
          api: '결제 승인',
          bind: { orderId: '{{orderId}}', amount: '{{amount}}' },
          values: { paymentKey: 'DEV-{{orderId}}' },
        },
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
    //   1) '주문 — 담기→체크아웃→결제' 로 주문을 만들고 orderId/amount 를 확인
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
  {
    // 교환은 환불이 없어 택배비를 깎을 데가 없다 → 그대로 추가결제로 넘어간다.
    // orderItemIds 를 비우면(=반품 대상 없음) 전 상품이 유지 상품이 되어
    // additionalCharge 가 택배비와 같아진다. 그 금액을 그대로 결제에 태운다.
    //
    // 선행조건: 결제까지 끝난 주문이어야 한다(환불된 주문이면 금액이 안 맞는다).
    // paymentKey 는 DEV- 우회다. 실 토스로 태우려면 '주문 — 실 PG 결제승인' 과 같은
    // 방식으로 결제창에서 받은 키를 붙여넣는다.
    label: '주문 — 교환 택배비 추가결제',
    data: {
      name: '주문 — 교환 택배비 추가결제',
      flow: [
        { api: '내 주문 목록', save: { orderId: '$.rows.0.orderId' } },
        {
          api: '추가결제 금액 확인',
          bind: { orderId: '{{orderId}}' },
          values: { orderItemIds: [], reasonCode: 'ETC' },
          save: { additionalCharge: '$.row.additionalCharge' },
        },
        {
          api: '추가결제 실행',
          bind: { orderId: '{{orderId}}', amount: '{{additionalCharge}}' },
          values: { paymentKey: 'DEV-{{orderId}}-fee' },
        },
        // 결제 이력에 ADDITIONAL 한 건이 더 쌓였는지 확인한다.
        { api: '주문 상세', bind: { orderId: '{{orderId}}' } },
      ],
    },
  },

  // ── 쿠폰 ─────────────────────────────────────────────────────────────────────
  // 쿠폰은 BOS(발행)와 앱(등록·사용)에 걸쳐 있어 한 플로우로 못 묶는다 — 모듈이
  // 다르고 Authorization 도 따로다. 그래서 셋으로 나눠 두고, 코드 문자열만 사람이
  // 옮긴다(실 PG paymentKey 를 손으로 옮기는 것과 같은 이유).
  //   1) BOS 로 마스터쿠폰을 만들고 미배정 발행 → 개별쿠폰코드를 얻는다
  //   2) 앱에서 그 코드를 등록하고 쿠폰함에 뜨는지 본다
  //   3) 장바구니를 채운 뒤 쿠폰을 적용해 결제하고, 사용완료로 넘어가는지 본다
  {
    // 발행 응답은 { issued, issuedCount, maxIssueCount } 뿐이라 코드가 안 온다.
    // 코드를 보려면 발급쿠폰 목록을 마스터쿠폰으로 걸러 읽어야 한다.
    label: 'BOS — 쿠폰 등록→미배정 발행→코드 확인',
    data: {
      name: 'BOS — 쿠폰 등록→미배정 발행→코드 확인',
      flow: [
        {
          api: '마스터쿠폰 등록',
          // 금액형 5,000원. 최소구매가 0 이라 어떤 장바구니에도 붙고,
          // 5,000원이면 100원 최소결제액 가드에도 안 걸린다.
          // 기간은 넉넉히 잡는다 — 짧게 두면 다음 날 플로우가 만료로 죽는다.
          values: {
            name: 'flow-tester 테스트 쿠폰',
            startAt: '2026-01-01T00:00:00.000Z',
            endAt: '2027-12-31T23:59:59.000Z',
            discountType: 'AMOUNT',
            minPurchaseAmount: 0,
            discountAmount: 5000,
            maxIssueCount: 100,
            services: ['SHOPPING_MALL'],
          },
          save: { masterCouponId: '$.row._id' },
        },
        {
          api: '쿠폰 발행',
          bind: { masterCouponId: '{{masterCouponId}}' },
          // memberNos 를 비우고 quantity 만 줘야 미배정 발행이다(둘 다 주면 400).
          values: { quantity: 1 },
        },
        // 여기 응답의 rows[0].code 가 다음 플로우에 손으로 옮길 16자리다.
        {
          api: '발급쿠폰 목록',
          bind: { masterCouponId: '{{masterCouponId}}' },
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
  {
    // 핵심 플로우. 선행조건: 위 두 플로우로 쿠폰이 내 계정에 등록돼 있어야 한다.
    //
    // 사용가능 조회는 파라미터가 없다 — 서버가 내 장바구니를 직접 읽어 금액을 잡는다.
    // 그래서 담기 스텝이 반드시 앞에 와야 하고, 여기서 나온 issuedCouponId 를
    // 체크아웃에 그대로 넘기면 선점까지 이어진다.
    label: '쿠폰 — 담기→사용가능→쿠폰 적용 결제',
    data: {
      name: '쿠폰 — 담기→사용가능→쿠폰 적용 결제',
      flow: [
        { api: '고객 상품 목록 조회', save: { productId: '$.rows[saleStatus=ON_SALE]._id' } },
        { api: '장바구니 담기', bind: { productId: '{{productId}}' }, values: { quantity: 1 } },
        // 지금 장바구니에 실제로 적용 가능한 쿠폰만 내려온다. 비어 있으면
        // 최소구매가 미달이거나, 이미 선점됐거나, 적용 후 결제금액이 100원 미만이다.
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
        // couponDiscount 와 coupon 스냅샷이 채워져 있어야 한다.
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
]
