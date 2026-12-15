# Phân tích và thiết kế hệ thống quản lý khách sạn

Bộ tài liệu phân tích và thiết kế này mô tả đầy đủ nghiệp vụ, kiến trúc phần mềm, cơ sở dữ liệu và trợ lý AI điều phối cho một khách sạn một cơ sở (từ lúc lễ tân tra phòng, nhận khách, ghi dịch vụ, trả phòng – thu tiền đến lúc buồng phòng bàn giao phòng sạch và quản lý đối soát doanh thu).

- **Nhóm thực hiện:** Nhóm 13 — **Nguyễn Quang Nhân** (202419082), **Phạm Ngọc Anh** (20206117), **Ngô Thế Bằng** (20206121), **Doãn Minh Dương** (202419046).
- **Mô hình trực quan:** [Mở file mô hình Draw.io (15 tab)](model/KhachSan.drawio) · Bộ ảnh xuất độ phân giải cao nằm tại [assets/diagrams/](assets/diagrams/).

---

## A. Khảo sát và xác định bài toán

**Bối cảnh giả định.** Khách sạn quy mô vừa và nhỏ (3 tầng, 8 phòng mẫu thuộc 3 hạng phòng `Standard`, `Deluxe`, `Family` và 5 dịch vụ nội bộ) tiếp nhận yêu cầu đặt phòng qua điện thoại hoặc trực tiếp tại quầy. Trước khi số hóa, lễ tân ghi phiếu trên bảng tính, ghi dịch vụ phát sinh rời rạc, buồng phòng báo tiến độ qua tin nhắn và quản lý phải tổng hợp phiếu thu thủ công cuối ca.

| Bên liên quan | Nhu cầu |
|---|---|
| Khách đặt và khách lưu trú | Được xác nhận đúng phòng, đúng kỳ lưu trú và nhận thông tin khoản thu rõ ràng, minh bạch. Khách làm việc gián tiếp qua lễ tân. |
| Lễ tân (`DESK` — Nguyễn Minh Thư) | Tra phòng trống, sức chứa và lịch phòng 7 ngày; lập/hủy phiếu; nhận khách, ghi dịch vụ, thu tiền, in phiếu thu và bàn giao phòng cho buồng phòng; tra cứu nhanh qua Trợ lý AI. |
| Nhân viên buồng phòng (`HOUSE` — Trần Thị Hoa) | Nắm danh sách phòng cần dọn theo thứ tự ưu tiên theo lịch đón khách và xác nhận phòng đã sẵn sàng. |
| Quản lý (`MANAGER` — Phạm Quốc Hùng) | Theo dõi tổng quan ca trực, điều phối bảo trì, quản trị bảng giá phòng/dịch vụ, đối chiếu doanh thu, nhật ký sự kiện và kiểm toán truy vấn AI. |

| Hiện trạng giả định | Hạn chế | Mục tiêu hệ thống mới |
|---|---|---|
| Nhận yêu cầu, tra lịch thủ công, ghi phiếu rời. | Hai ca dễ giữ trùng một phòng trong khoảng ngày giao nhau. | Kiểm tra và giữ phòng theo khoảng nửa mở `[đến, đi)` trong một giao dịch nguyên tử. |
| Nhận phòng dựa vào hỏi miệng giữa các ca. | Lễ tân dễ giao nhầm phòng còn bẩn hoặc đang có khách. | Khóa nhận phòng khi buồng chưa `READY` hoặc đang có lượt `IN_HOUSE` khác. |
| Ghi dịch vụ rời, cộng tay khi trả phòng. | Bỏ sót khoản thu, nhầm đơn giá sau khi đổi bảng giá hoặc ghi thu lặp. | Chốt đơn giá tại thời điểm đặt/ghi dịch vụ; thu đủ một lần trong cùng giao dịch hoàn tất lượt. |
| Bàn giao dọn phòng qua tin nhắn, gom phiếu cuối ca. | Khó ưu tiên dọn phòng sắp đón khách và khó đối soát doanh thu theo ngày/hạng phòng. | Cung cấp hàng chờ dọn ưu tiên, lịch 7 ngày, báo cáo đa chiều và Trợ lý AI điều phối tuân thủ RBAC. |

**Phạm vi.** Hệ thống nội bộ quản lý hồ sơ khách đặt, phiếu đặt, lịch phòng, nhận phòng, 5 dịch vụ phát sinh (`BF`, `LD`, `MB`, `AP`, `SP`), trả phòng, thu tiền, dọn phòng, bảo trì, quản trị bảng giá, báo cáo đối soát và Trợ lý AI điều phối chỉ đọc kèm kiểm toán (`ai_action_logs`). Kỳ lưu trú tính theo ngày, tiền VND, ba vai trò sử dụng trực tiếp. Các hướng mở rộng ngoài phạm vi bản hiện tại gồm cổng đặt phòng trực tuyến cho khách, nhiều cơ sở, đặt cọc/hoàn tiền và hóa đơn điện tử.

### Quy tắc nghiệp vụ (BR-01 – BR-08)

| Mã | Quy tắc |
|---|---|
| **BR-01** | Khoảng giữ phòng là nửa mở **`[ngày đến, ngày đi)`**, với `ngày đến >= hôm nay` và `ngày đi > ngày đến`. Hai lượt của cùng một phòng trùng lịch khi `đến_mới < đi_cũ` và `đến_cũ < đi_mới` với lượt cũ đang ở trạng thái `BOOKED` hoặc `IN_HOUSE`. Phòng đang `IN_HOUSE` bị loại khỏi tra cứu có ngày đến là hôm nay cho tới khi khách trả thực tế. |
| **BR-02** | Một phiếu đặt có ít nhất 1 lượt phòng (`1..*`). Các lượt lập cùng phiếu dùng chung kỳ lưu trú và số khách ban đầu; kiểm tra sức chứa hạng phòng và trạng thái bảo trì. Giá phòng theo đêm (`nightly_rate`) được **chốt tại thời điểm đặt**, không bị thay đổi khi Quản lý cập nhật bảng giá sau này (UC13). Hồ sơ khách định danh duy nhất theo số điện thoại chuẩn hóa (`8–15` chữ số, tùy chọn `+`) và kiểm tra khớp họ tên khi tái sử dụng. |
| **BR-03** | Vòng đời lượt phòng tuân theo `BOOKED → IN_HOUSE → COMPLETED` hoặc `BOOKED → CANCELLED`. Hủy theo từng lượt `BOOKED` giải phóng lịch ngay lập tức. Nhận phòng chỉ hợp lệ trong khoảng `[arrival_date, departure_date)`, khi buồng `READY` và phòng chưa có lượt `IN_HOUSE` nào khác. |
| **BR-04** | Tình trạng vận hành lưu trữ gồm `READY`, `DIRTY`, `MAINTENANCE`; giá trị `OCCUPIED` (`Có khách`) suy ra động từ lượt `IN_HOUSE`. Sau trả phòng hoặc kết thúc bảo trì, phòng tự động chuyển về `DIRTY`. Chỉ nhân viên xác nhận bàn giao dọn phòng mới đưa về `READY`. Chỉ cho phép vào `MAINTENANCE` khi phòng không còn lượt `BOOKED` hoặc `IN_HOUSE`. |
| **BR-05** | Chỉ ghi dịch vụ cho lượt `IN_HOUSE` với số lượng nguyên `1–999` và **chốt đơn giá tại thời điểm ghi** (`unit_price`). Tiền phòng bằng số đêm đã đặt nhân giá chốt; bản đầu giữ nguyên kỳ đã đặt khi tính tiền. |
| **BR-06** | Thu đủ một lần duy nhất cho mỗi lượt phòng qua `CASH` (Tiền mặt) hoặc `TRANSFER` (Chuyển khoản). Ghi bản ghi thu (`payments`), cập nhật lượt `COMPLETED` và chuyển phòng về `DIRTY` diễn ra trong cùng một giao dịch nguyên tử (khóa ngoại trì hoãn khớp `paid_at = checked_out_at`). Doanh thu thống kê theo ngày thu (`paid_at`). Mã phiếu thu (`PT-0001`, ...) suy ra từ khóa chính `payments.id`. |
| **BR-07** | Trạng thái phiếu đặt suy ra từ tập lượt con: tất cả `CANCELLED` → `Đã hủy`; mọi lượt đã kết thúc và có ít nhất một lượt `COMPLETED` → `Đã kết thúc`; có lượt `IN_HOUSE` hoặc có lượt `COMPLETED` khi phiếu vẫn còn lượt mở → `Đang thực hiện`; các trường hợp còn lại → `Đã xác nhận`. |
| **BR-08** | **Trợ lý AI điều phối (RBAC & Human-in-the-Loop):** AI Agent chỉ được gọi các công cụ **chỉ đọc (Read-Only)** sau khi vượt qua kiểm tra phân quyền theo vai trò: `HOUSE` bị chặn truy vấn doanh thu, hóa đơn/tiền và số điện thoại/hồ sơ khách; `DESK` bị chặn báo cáo doanh thu tổng hợp và quản trị bảng giá; chỉ `MANAGER` được phân tích doanh thu. Mọi đề xuất hành động (prefill đặt phòng, mở phiếu, về sơ đồ phòng) đều yêu cầu nhân viên **xác nhận thủ công trên giao diện**; mọi truy vấn `ALLOWED` / `DENIED` / `CONFIRMED` đều được ghi vết bất biến vào `ai_action_logs` (CSDL) và `state.aiLogs` (prototype). |

---

## B. Yêu cầu hệ thống

### Yêu cầu chức năng và vai trò (UC01 – UC14)

| Mã | Use case | Vai trò | Kết quả |
|---|---|---|---|
| **UC01** | Đăng nhập | Lễ tân, Buồng phòng, Quản lý | Cấp phiên theo vai trò nhân sự (`letan01`, `buong01`, `quanly01`) và điều hướng phù hợp. |
| **UC02** | Xem tổng quan | Cả ba | Cảnh báo đầu ca (`getShiftAlerts`), lịch phòng 7 ngày (`getRoomTimeline`), sơ đồ phòng và nhật ký ca trực. Buồng phòng chỉ xem số liệu phòng cần bàn giao. |
| **UC03** | Tra phòng trống | Lễ tân | Danh sách phòng thỏa kỳ `[đến, đi)`, loại phòng, sức chứa và không bảo trì. |
| **UC04** | Tạo phiếu đặt | Lễ tân | Một phiếu đặt (`KS-xxxx`) và một hoặc nhiều lượt `BOOKED` đã chốt đơn giá. |
| **UC05** | Tra cứu và xem phiếu | Lễ tân, Quản lý | Tìm theo mã phiếu, tên, SĐT hoặc số phòng; xem stepper trạng thái lượt và modal phiếu thu. |
| **UC06** | Hủy lượt phòng | Lễ tân | Lượt `BOOKED` chuyển `CANCELLED` và giải phóng khoảng lịch ngay (`«extend»` từ UC05). |
| **UC07** | Nhận phòng | Lễ tân | Lượt `BOOKED` đủ điều kiện chuyển `IN_HOUSE` và phòng hiển thị `Có khách`. |
| **UC08** | Ghi dịch vụ | Lễ tân | Ghi thêm dòng dịch vụ (5 dịch vụ chuẩn) với đơn giá chốt và cập nhật tạm tính (`«extend»` từ UC07). |
| **UC09** | Trả phòng và thu tiền | Lễ tân | Sinh 1 phiếu thu (`PT-xxxx`), lượt `COMPLETED`, phòng chuyển `DIRTY` và phát sự kiện `STAY_CHECKED_OUT`. |
| **UC10** | Bàn giao phòng đã dọn | Buồng phòng, Quản lý | Phòng `DIRTY` (ưu tiên theo hàng chờ `URGENT/HIGH/NORMAL`) chuyển sang `READY`. |
| **UC11** | Bắt đầu hoặc kết thúc bảo trì | Quản lý | Đưa phòng rảnh vào `MAINTENANCE` hoặc kết thúc bảo trì về `DIRTY`. |
| **UC12** | Xem báo cáo doanh thu | Quản lý | Tổng thu, tách doanh thu phòng/dịch vụ, thống kê theo phương thức, theo hạng phòng, theo ngày, danh sách phiếu thu, xuất CSV và nhật ký `aiLogs`. |
| **UC13** | Quản trị bảng giá phòng/dịch vụ | Quản lý | Cập nhật đơn giá `room_types` (≥ 100.000đ) và `services` (≥ 10.000đ) cho lượt mới mà không ảnh hưởng đơn giá đã chốt của lượt cũ (BR-02/BR-05). |
| **UC14** | Tra cứu & đề xuất điều phối bằng AI Agent | Lễ tân, Buồng phòng, Quản lý | Hỏi đáp tiếng Việt qua drawer `Trợ lý AI Điều phối` có 4 gợi ý theo vai trò, vết gọi tool (`OK`/`DENIED`), nút điều hướng Human-in-the-Loop (`«extend»` từ UC03 và UC12). |

> **Lưu ý chuẩn UML:** `UC01 Đăng nhập` là **điều kiện trước (Precondition)** của các thao tác UC02–UC14, **không** vẽ quan hệ `«include»` từ mọi use case về UC01. Các quan hệ mở rộng chuẩn là `UC06 —«extend»→ UC05`, `UC08 —«extend»→ UC07`, `UC14 —«extend»→ UC03` và `UC14 —«extend»→ UC12`.

### Yêu cầu phi chức năng (NFR-01 – NFR-09)

Đây là các **mục tiêu thiết kế để kiểm thử khi triển khai bản vận hành**:

| Mã | Nhóm | Tiêu chí kiểm thử |
|---|---|---|
| **NFR-01** | Hiệu năng | 95% lượt tra phòng phản hồi trong tối đa 2 giây với 100 phòng, 20.000 lượt phòng và 10 người dùng đồng thời trong môi trường kiểm thử. |
| **NFR-02** | Hiệu năng | Báo cáo 1 tháng (theo phương thức, hạng phòng, ngày) trả về trong tối đa 3 giây ở phân vị 95 với 100.000 phiếu thu lịch sử. |
| **NFR-03** | Bảo mật | Mọi yêu cầu nghiệp vụ và AI Agent đều qua kiểm tra vai trò (RBAC). Chặn tuyệt đối các luồng trái quyền: Buồng phòng đọc hồ sơ/SĐT khách hoặc doanh thu, Lễ tân vào bảo trì/bảng giá/báo cáo doanh thu, hoặc người dùng chưa đăng nhập ghi khoản thu. |
| **NFR-04** | Bảo mật | Tài khoản vận hành lưu mật khẩu băm kèm salt; phiên tự hết hiệu lực sau 30 phút không hoạt động (hiển thị badge chính sách ngay tại màn hình đăng nhập). |
| **NFR-05** | Sẵn sàng | Mục tiêu 99,5% trong giờ vận hành theo tháng; kiểm tra sức khỏe mỗi phút; khôi phục từ bản sao lưu trong 60 phút. |
| **NFR-06** | Dễ sử dụng | Ít nhất 4/5 lễ tân thử nghiệm hoàn thành một phiếu đặt phòng trong tối đa 2 phút sau một lượt hướng dẫn; hỗ trợ bảng giá nhanh, lịch 7 ngày trực quan và modal in phiếu thu. |
| **NFR-07** | Tin cậy | Hai yêu cầu đồng thời giữ cùng phòng và kỳ giao nhau chỉ ghi được tối đa một yêu cầu (`BEGIN IMMEDIATE`); lỗi giữa bước ghi thu và hoàn tất lượt phải rollback 100% thay đổi (`CheckoutFacade` & deferred FK). |
| **NFR-08** | Bảo trì | Toàn bộ nghiệp vụ đặt, nhận, trả phòng, bảng giá, báo cáo và AI Agent kiểm thử tự động độc lập qua `createHotelService` với đồng hồ và kho dữ liệu giả lập mà không cần khởi động trình duyệt hay CSDL. |
| **NFR-09** | An toàn AI & Kiểm toán | Mọi câu hỏi AI qua `askAgent` thực thi dưới 500ms trên công cụ chỉ đọc cục bộ, không tự ý ghi biến đổi dữ liệu (Human-in-the-Loop), và lưu vết bất biến (`ai_log_no_update`, `ai_log_no_delete`) đầy đủ trạng thái `ALLOWED` / `DENIED` / `CONFIRMED`. |

---

## C. Đặc tả Use Case trọng tâm

### UC04 — Tạo phiếu đặt

| Trường | Nội dung |
|---|---|
| **Actor** | Lễ tân |
| **Mô tả** | Lập phiếu giữ một hoặc nhiều phòng cho khách theo cùng kỳ lưu trú `[ngày đến, ngày đi)`. |
| **Điều kiện trước** | Lễ tân đã đăng nhập (UC01). Danh mục loại phòng, phòng và bảng giá có dữ liệu. |
| **Luồng chính** | **1.** Lễ tân nhập khoảng ngày, số khách mỗi phòng và loại phòng (tùy chọn). **2.** Hệ thống lọc phòng không bảo trì, đủ sức chứa và không trùng `[đến, đi)`. **3.** Lễ tân chọn một hoặc nhiều phòng, nhập họ tên + SĐT và xác nhận. **4.** Hệ thống mở giao dịch (`BEGIN IMMEDIATE`) kiểm tra lại khách, phòng, sức chứa, trạng thái và lịch. **5.** Tạo hoặc tái sử dụng `Guest`, ghi `Reservation` + các `RoomStay` (`BOOKED`, chốt `nightly_rate`) và phát sự kiện `BOOKING_CREATED`. **6.** Commit và hiển thị mã phiếu `KS-xxxx`. |
| **Luồng thay thế / Ngoại lệ** | **2a.** Tiêu chí sai hoặc hết phòng → sửa tiêu chí tìm lại. **4a.** SĐT đã thuộc hồ sơ có tên khác → báo lỗi xác minh. **4b.** Một trong các phòng chọn vừa bị giữ hoặc bảo trì → rollback toàn bộ phiếu, giữ nguyên input trên form để chọn lại. |
| **Điều kiện sau** | Thành công có 1 phiếu và đủ số lượt `BOOKED`; thất bại giữ nguyên hoàn toàn lịch và hồ sơ khách. |

### UC07 — Nhận phòng

| Trường | Nội dung |
|---|---|
| **Actor** | Lễ tân |
| **Mô tả** | Giao một phòng theo lượt `BOOKED` khi khách đến nhận phòng. |
| **Điều kiện trước** | Lễ tân đã đăng nhập và mở chi tiết phiếu. |
| **Luồng chính** | **1.** Chọn lượt `BOOKED` và bấm Nhận phòng. **2.** Hệ thống kiểm tra lượt `BOOKED`, `from <= today < to`, buồng `READY` và phòng chưa có lượt `IN_HOUSE` khác. **3.** Ghi `checked_in_at`, chuyển lượt sang `IN_HOUSE` và phát sự kiện `CHECK_IN`. **4.** Phòng hiển thị trạng thái `Có khách` (`OCCUPIED`). |
| **Luồng thay thế / Ngoại lệ** | **2a.** Chưa tới ngày hoặc đã quá ngày nhận → báo lỗi và dừng. **2b.** Phòng đang `DIRTY`, `MAINTENANCE` hoặc đang có khách → từ chối và yêu cầu xử lý buồng trước. |
| **Điều kiện sau** | Thành công có đúng một lượt `IN_HOUSE` tại phòng (đảm bảo bởi unique partial index `idx_one_in_house_per_room`). |

### UC09 — Trả phòng và thu tiền

| Trường | Nội dung |
|---|---|
| **Actor** | Lễ tân |
| **Mô tả** | Tính tổng phí, xác nhận thu đủ thực tế, hoàn tất lượt lưu trú và bàn giao buồng cần dọn. |
| **Điều kiện trước** | Lễ tân đã đăng nhập. Lượt đang `IN_HOUSE` và chưa có bản ghi `payments`. |
| **Luồng chính** | **1.** Lễ tân mở phần Trả phòng trên chi tiết phiếu. **2.** `CheckoutFacade.preview()` trả về tiền phòng (kỳ đặt × giá chốt), chi tiết dịch vụ và tổng cần thu. **3.** Lễ tân chọn phương thức (`CASH`/`TRANSFER`) và xác nhận số tiền. **4.** `CheckoutFacade.confirmCheckout()` mở giao dịch `BEGIN IMMEDIATE`, đọc lại lượt và đối soát lại tổng tiền. **5.** Ghi `Payment`, chuyển `RoomStay` sang `COMPLETED` (cùng timestamp `paid_at = checked_out_at`), chuyển `Room` sang `DIRTY`, commit và phát sự kiện `STAY_CHECKED_OUT` lên `HotelEventBus`. **6.** Hiển thị mã phiếu thu (`PT-xxxx`) và cho phép mở modal in biên lai. |
| **Luồng thay thế / Ngoại lệ** | **4a.** Số tiền xác nhận lệch tổng hoặc phương thức không hợp lệ → rollback toàn bộ (state giữ nguyên từng bit) và yêu cầu đối soát lại. **4b.** Lượt đã thanh toán → từ chối thu lặp. |
| **Điều kiện sau** | Thành công tạo đúng 1 `Payment`, 1 lượt `COMPLETED`, 1 phòng `DIRTY` và cập nhật hàng chờ dọn + nhật ký ca trực. |

---

## D. Mô hình phân tích, thiết kế & CSDL

### 1. Sơ đồ phân cấp và DFD (Tabs 1 – 5)

Bộ mô hình phân tích có cấu trúc trong [KhachSan.drawio](model/KhachSan.drawio) gồm **7 nhóm chức năng** (`1. Xác thực người dùng` → `7. Hỗ trợ vận hành bằng AI Agent`), DFD ngữ cảnh (3 tác nhân ngoài), DFD mức 0 (7 tiến trình `1.0–7.0` và 6 kho dữ liệu `D1–D6`) và DFD mức 1 cho hai tiến trình trọng tâm `2.0` và `4.0` (cân bằng luồng 100% với mức 0):

| Tiến trình DFD L0 | Các luồng chính vào / ra | Kho dữ liệu |
|---|---|---|
| **1.0 Xác thực người dùng** | Thông tin đăng nhập ↔ Phiên và vai trò | `D1 Tài khoản`, `D6 Nhật ký & AI Audit` |
| **2.0 Quản lý đặt phòng** | Tiêu chí tra, yêu cầu lập/hủy/xem phiếu ↔ Phòng trống, mã phiếu, chi tiết | `D2 Phòng và loại phòng`, `D3 Khách và lịch đặt` |
| **3.0 Phục vụ lưu trú** | Yêu cầu nhận phòng, ghi dịch vụ ↔ Trạng thái `IN_HOUSE`, tạm tính | `D2`, `D3`, `D4 Dịch vụ` |
| **4.0 Thu tiền và trả phòng** | Yêu cầu trả phòng, xác nhận thu ↔ Bảng phí, phiếu thu `PT-xxxx` hoặc rollback | `D2`, `D3`, `D4`, `D5 Phiếu thu`, `D6` |
| **5.0 Vận hành buồng phòng** | Xem hàng chờ/lịch 7 ngày, xác nhận `READY`, bật/tắt bảo trì ↔ Trạng thái phòng | `D2`, `D3`, `D6` |
| **6.0 Quản trị bảng giá và báo cáo** | Cập nhật giá phòng/dịch vụ, lọc báo cáo, tổng quan ↔ Bảng giá mới, báo cáo & đối soát | `D2`, `D3`, `D4`, `D5`, `D6` |
| **7.0 Hỗ trợ vận hành bằng AI Agent** | Câu hỏi AI theo vai trò ↔ Đề xuất Human-in-the-Loop hoặc từ chối RBAC | `D1`, `D2`, `D3`, `D4`, `D5`, `D6` |

### 2. Sơ đồ hướng đối tượng (Tabs 7 – 14)

| Use Case / Góc nhìn | Sơ đồ trong `KhachSan.drawio` | Thành phần chính |
|---|---|---|
| **UC01–UC14** | Tab 7 `Use Case khách sạn` | 3 tác nhân nhân sự, System Boundary, `«extend»` (`UC06→UC05`, `UC08→UC07`, `UC14→UC03/UC12`), ghi chú Precondition cho UC01. |
| **UC04** | Tab 8 `Hoạt động đặt phòng` · Tab 10 `Lớp phân tích` · Tab 11 `Trình tự tạo phiếu đặt` | Swimlane `Lễ tân \| Hệ thống`; BCE `ReservationForm`, `BookingController`, `Guest`, `Room`, `Reservation`, `RoomStay`; Sequence có `alt` hợp lệ / rollback. |
| **UC09** | Tab 9 `Hoạt động trả phòng` · Tab 12 `Trình tự trả phòng` | Swimlane `Lễ tân \| Hệ thống`; `BookingDetailView`, `CheckoutFacade`, `BillingService`, `RoomStay & Store`, `TransactionPort`, `HotelEventBus` với nhánh rollback. |
| **UC14** | Tab 13 `Trình tự trợ lý AI Agent` | `Nhân viên`, `AIAssistantDrawer`, `AIAgentController`, `Identity`, `ToolRegistry / ReadPorts`, `AIActionLog` với nhánh `alt` `ALLOWED` vs `DENIED`. |
| **Class Diagram** | Tab 14 `Class Diagram khách sạn` | 10 lớp thực thể + `BookingService`, `CheckoutFacade`, `HotelEventBus`, `«interface» IAgentTool`, `RoomSearchTool`, `RevenueInsightTool` cùng ký hiệu Composition (`◆`), Aggregation (`◇`) và Realization (`◁..`). |

### 3. Kiến trúc 5 tầng & 7 Subsystem (Tab 15)

Hệ thống áp dụng **kiến trúc phân tầng trong một ứng dụng** với 5 tầng rõ rệt và 7 subsystem giao tiếp qua interface tường minh:

| Tầng | Trách nhiệm và phụ thuộc |
|---|---|
| **Presentation** | Điều hướng theo vai trò, Lịch phòng 7 ngày, tạo/xem phiếu, ghi dịch vụ, modal Phiếu thu, bảng giá và Drawer AI Agent. Gọi tầng Application. |
| **Application / Service** | Kiểm tra quyền RBAC, điều phối use case, `CheckoutFacade`, `TransactionPort`, `HotelEventBus`. Dùng lớp Domain và cổng Data Access. |
| **Domain / Business** | Quy tắc trùng lịch `[a, b)`, đơn giá chốt, chuyển trạng thái lượt, tính phí và đối soát báo cáo; độc lập hoàn toàn với DOM và SQLite. |
| **Data Access** | Hiện thực các cổng kho dữ liệu và giao dịch (`SQLite Adapter` hoặc `In-Memory Store` khi kiểm thử). |
| **Database** | SQLite `STRICT` với 10 bảng, khóa ngoại trì hoãn, index có điều kiện, view `stay_balance` và hệ thống 12 trigger bất biến / toàn vẹn. |

| Subsystem | Interface cung cấp | Trách nhiệm & phụ thuộc |
|---|---|---|
| **Identity** | `IIdentity.signIn(username, password)`, `requireRole(session, action)` | Xác thực, phiên 30 phút và kiểm soát RBAC. |
| **Reservation** | `IReservation.getAvailability(query)`, `createReservation(cmd)`, `getReservation(id)`, `cancelStay(stayId)` | Tra phòng trống, tạo/hủy phiếu và quản lý `Guest`. |
| **RoomOps** | `IRoomOps.listRooms()`, `getTimeline()`, `getHousekeepingQueue()`, `markReady()`, `setMaintenance()` | Tình trạng buồng, lịch 7 ngày, hàng chờ dọn ưu tiên và bảo trì. |
| **Stay** | `IStay.checkIn(stayId)`, `registerUsage(stayId, serviceId, qty)` | Thủ tục nhận phòng và ghi nhận dịch vụ phát sinh. |
| **Billing** | `ICheckout.preview(stayId)`, `confirmCheckout(role, stayId, method, amount)` | Tính phí và ghi thu – hoàn tất lượt nguyên tử; phát sự kiện lên `HotelEventBus`. |
| **Reporting** | `IReporting.dashboard(role, date)`, `revenueByDate(from, to)`, `updateCatalogPrice()` | Tổng quan ca trực, báo cáo doanh thu đa chiều và quản trị bảng giá (UC13). |
| **AIAssistant** | `IAIAgentService.askAgent(role, prompt, today)`, `listQuickPrompts(role)`, `logAction(...)` | Điều phối công cụ chỉ đọc (ReadPorts) sau kiểm tra `IIdentity`, trả đề xuất Human-in-the-Loop và lưu vết `AIActionLog`. |

### 4. Mô hình dữ liệu và CSDL SQLite (10 thực thể — Tab 6)

| Thực thể / Lớp | Bảng SQLite (`STRICT`) | Khóa, ràng buộc và bản số |
|---|---|---|
| `StaffAccount` | `users` | `PK id`, `UQ username (NOCASE)`, `role IN ('DESK','HOUSE','MANAGER')`. Quan hệ `1 — 0..*` tới phiếu đặt, dịch vụ ghi, khoản thu và truy vấn AI. |
| `RoomType` | `room_types` | `PK id`, `UQ code`, `capacity > 0`, `nightly_rate > 0`. Quan hệ `1 — 0..*` tới `rooms`. |
| `Room` | `rooms` | `PK id`, `UQ room_number`, `FK room_type_id`, `condition IN ('READY','DIRTY','MAINTENANCE')`. Quan hệ `1 — 0..*` tới `room_stays`. |
| `Guest` | `guests` | `PK id`, `full_name (2..100)`, `UQ phone`. Quan hệ `1 — 0..*` tới `reservations`. |
| `Reservation` | `reservations` | `PK id`, `FK guest_id`, `FK created_by`. Quan hệ `1 — 1..*` tới `room_stays`. |
| `RoomStay` | `room_stays` | `PK id`, `FK reservation_id`, `FK room_id`, `UQ (reservation_id, room_id)`, `UQ (id, checked_out_at)`. Phân giải quan hệ N–N `reservations ↔ rooms`, chốt `nightly_rate` và kỳ `[arrival_date, departure_date)`. |
| `Service` | `services` | `PK id`, `UQ code`, `unit_price > 0`. Quan hệ `1 — 0..*` tới `service_usages`. |
| `ServiceUsage` | `service_usages` | `PK id`, `FK room_stay_id`, `FK service_id`, `FK recorded_by`, `quantity (1..999)`, chốt `unit_price`. Phân giải N–N `room_stays ↔ services`; có trigger cấm sửa/xóa (`usage_no_update`, `usage_no_delete`). |
| `Payment` | `payments` | `PK id`, `FK/UQ room_stay_id`, `FK received_by`, khóa ngoại trì hoãn `(room_stay_id, paid_at) → room_stays(id, checked_out_at)`. Quan hệ `1 — 0..1` với `room_stays`; có trigger cấm sửa/xóa (`payment_no_update`, `payment_no_delete`). |
| `AIActionLog` | `ai_action_logs` | `PK id`, `FK user_id`, `role`, `prompt`, `intent`, `tool_used`, `decision_status IN ('ALLOWED','DENIED','CONFIRMED')`, `created_at`. Index `idx_ai_logs_user_time` và trigger bất biến `ai_log_no_update`, `ai_log_no_delete`. |

Xem chi tiết DDL, view `stay_balance`, 8 index và 12 trigger kiểm soát toàn vẹn tại [database/schema.sql](database/schema.sql).

### 5. Ba Design Pattern áp dụng

| Vấn đề | Pattern & Áp dụng | Lợi ích | Đánh đổi |
|---|---|---|---|
| **1. Quy trình trả phòng gồm nhiều bước dễ lỗi đồng bộ** (tính phí, kiểm tiền, ghi `Payment`, đóng `RoomStay`, chuyển phòng `DIRTY`). | **Facade (`CheckoutFacade`).** Giao diện và dịch vụ chỉ gọi `CheckoutFacade.preview(state, stayId)` và `CheckoutFacade.confirmCheckout(state, role, stayId, method, amount, today, bus)`. Toàn bộ bất biến được kiểm tra trước khi đột biến dữ liệu. | Giảm phụ thuộc từ Presentation xuống các lớp/bảng con; tập trung điểm kiểm soát giao dịch nguyên tử (nếu sai tiền hoặc sai quyền, state không đổi một bit). | Cần giữ phạm vi Facade gọn trong use case trả phòng, tránh biến Facade thành "God object" ôm nghiệp vụ của module khác. |
| **2. Cần kiểm thử nghiệp vụ chính xác ngày/giờ và sự kiện mà không phụ thuộc DOM hay CSDL thật.** | **Dependency Injection (`createHotelService`).** Truyền `state`, hàm đồng hồ `clock` và `bus` qua `createHotelService({ state, clock, bus })` ở biên khởi tạo (hoặc tiêm `TransactionPort`/SQLite Adapter ở bản máy chủ). | Cho phép chạy kiểm thử tự động các tình huống biên ngày (`[a,b)` vs `[b,c)`), khóa đồng hồ cố định và thay đổi adapter lưu trữ không cần sửa Domain. | Phát sinh thêm các interface/cổng trừu tượng và cấu hình nối phụ thuộc lúc khởi động ứng dụng. |
| **3. Cần cập nhật Nhật ký ca trực (`auditLogs`) và Hàng chờ dọn phòng ngay khi nghiệp vụ phát sinh nhưng không muốn gộp logic đó vào các hàm giao dịch lõi.** | **Observer (`createEventBus`).** `createEventBus()` cung cấp `subscribe(eventType, fn)`, `unsubscribe(eventType, fn)`, `publish(event)` (hỗ trợ wildcard `'*'`). `createHotelService` gắn mặc định `AuditLogObserver` lắng nghe `STAY_CHECKED_OUT`, `BOOKING_CREATED`, `CATALOG_UPDATED`, `AI_AGENT_*`, ... | Tách rời hoàn toàn giao dịch lõi (đặt phòng, trả phòng, bảng giá) khỏi các tác vụ phản ứng phụ (ghi audit log, cảnh báo buồng phòng), dễ mở rộng thêm listener mới. | Khó theo dõi thứ tự thực thi nếu có quá nhiều observer dây chuyền; cần đảm bảo cờ chống ghi lặp (`_auditLogged`) khi nhiều tầng cùng lắng nghe. |

---

## E. Prototype và kiểm thử tự động

Prototype tại [prototype/dist/index.html](prototype/dist/index.html) hoạt động 100% offline trên trình duyệt với đầy đủ các màn hình: **Đăng nhập nhân sự**, **Tổng quan (Lịch 7 ngày + Shift Alerts + Nhật ký Observer)**, **Danh sách đặt phòng**, **Tạo đặt phòng**, **Chi tiết phiếu & Modal Phiếu thu (`PT-0001`)**, **Buồng phòng theo tầng (kèm AI Priority)**, **Báo cáo doanh thu (SVG Charts + Đối soát + CSV + `aiLogs`)**, **Quản trị bảng giá (UC13)** và **Drawer Trợ lý AI Điều phối (UC14)** xuyên suốt mọi màn hình.

Hướng dẫn chạy kiểm thử tự động từ thư mục gốc `QuanLyKhachSan`:
- `node --test tests/hotel.test.js` — Chạy **14 test** nghiệp vụ JS (lọc phòng, xung đột đặt nhiều phòng, trả phòng & đối soát, Observer EventBus, CheckoutFacade atomic rollback, DI `createHotelService`, UC13 giữ nguyên giá chốt, timeline 7 ngày, hàng chờ dọn ưu tiên, Trợ lý AI RBAC `ALLOWED`/`DENIED`, báo cáo theo hạng phòng/ngày).
- `python tests/test_schema.py` — Chạy **8 test** SQLite (`STRICT`, khóa ngoại trì hoãn khi trả phòng, trùng lịch vs liền kề `[a,b)+[b,c)`, bảo trì/quá sức chứa, chuyển trạng thái không hợp lệ, trigger bất biến `service_usages`/`payments`, `guard_room_condition`, kiểm định & bất biến `ai_action_logs`).

Xem hướng dẫn kịch bản demo chi tiết và phân công Nhóm 13 tại [WORKFLOW.md](WORKFLOW.md).
