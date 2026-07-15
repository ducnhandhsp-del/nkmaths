# Thuê phòng — vận hành gọn 3 sub-tab

## Phạm vi

Phân hệ chỉ phục vụ một phòng học cho thuê, độc lập hoàn toàn với học phí và thu chi trung tâm. UI chỉ có ba sub-tab: **Ca thuê**, **Tiền thuê**, **Báo cáo**.

## Ca thuê

Là màn mặc định. Một bản ghi gồm tên ca/lớp, người thuê, SĐT, ngày, giờ, điều hòa, đơn giá, trạng thái, ghi chú và số đã thu/còn thiếu.

- Nút `Thêm ca thuê` tạo ca lẻ hoặc lịch lặp.
- Chọn nhanh giá 60.000đ không điều hòa / 70.000đ có điều hòa; vẫn được sửa đơn giá.
- Thao tác: Thu tiền, Sửa/Hoàn thành, Hủy; lịch lặp có Hủy chuỗi theo logic GAS sẵn có.
- Desktop dùng bảng; mobile dùng thẻ có cùng thao tác.

## Tiền thuê

Là sổ phiếu thu: ngày, ca thuê, người thuê, số tiền, hình thức, ghi chú. Cột công nợ hiển thị số còn thiếu của ca.

- Thêm phiếu thu phải chọn một ca còn thiếu.
- Hoàn tiền là giao dịch âm riêng, không xóa phiếu đã có.
- Lọc theo tháng và trạng thái thanh toán.

## Báo cáo

Chọn tháng để xem số ca, dự thu, đã thu ròng, còn phải thu đến hiện tại và danh sách ca còn nợ.

## Không còn trong điều hướng

Không có tab Tổng quan, Lịch phòng, Khách thuê hoặc Bảng giá. Các sheet/entity cũ vẫn giữ nguyên để không mất lịch sử; bảng giá chỉ dùng như lựa chọn trong form Ca thuê.

## Tiêu chí nghiệm thu

- Thanh sub-tab chỉ có 3 mục, không bị xuống dòng trên mobile.
- Từ Ca thuê ghi được phiếu thu và đổi trạng thái Hoàn thành.
- Từ Tiền thuê nhìn được công nợ từng ca.
- Báo cáo không ảnh hưởng số liệu tài chính trung tâm.
