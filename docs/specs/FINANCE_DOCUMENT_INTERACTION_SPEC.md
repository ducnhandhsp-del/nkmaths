# Finance document interaction

## Phạm vi

Thay đổi luồng thao tác trên màn Học phí, không đổi schema, dữ liệu hoặc quy tắc xác nhận chứng từ.

1. Bảng phiếu thu và phiếu chi mở modal chi tiết khi bấm vào dòng, kể cả chứng từ nháp. Cột thao tác chỉ giữ đường tắt xem biên lai hoặc phiếu chi; không hiển thị hủy, sửa hoặc điều chỉnh tại bảng/card.
2. Phiếu nháp được sửa từ modal chi tiết. Phiếu đã xác nhận không bị ghi đè; thay đổi nghiệp vụ tiếp tục đi qua bản ghi điều chỉnh có audit.
3. Modal chi tiết chứng từ dùng chung khung hiển thị cho phiếu thu và phiếu chi. Đây là nơi chứa xem chứng từ, sửa nháp hoặc điều chỉnh, icon hủy theo quyền và đóng modal.
4. Modal biên lai/phiếu chi là tầng xem và xuất ảnh riêng. Modal này chỉ có hành động lưu ảnh PNG và đóng; đóng bản xem quay lại modal chi tiết.
5. Modal công nợ bỏ menu “Thêm thao tác”. Khi cần thu, hiển thị trực tiếp “Thu học phí”; khi đã thu, hiển thị “Biên lai”; Zalo là hành động phụ. Dòng lịch sử phiếu thu mở chi tiết phiếu tương ứng.
6. Khối “Chu kỳ hiện tại” hiển thị phạm vi chu kỳ, mốc bắt đầu cần thu và phiếu gần nhất trên một hàng ba cột ở desktop; mobile chuyển thành một cột.

## Tiêu chí

- Không sửa trực tiếp phiếu đã xác nhận.
- Không thay đổi quyền server, snapshot chứng từ hoặc audit trail.
- Phiếu thu và phiếu chi có cùng mô hình tương tác.
- Các hành động bị giới hạn quyền không xuất hiện trên UI.
- Modal biên lai và phiếu chi không chứa thao tác sửa, điều chỉnh hoặc hủy.
