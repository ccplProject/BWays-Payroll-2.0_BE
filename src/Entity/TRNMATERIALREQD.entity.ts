import { Entity, Column, PrimaryColumn } from 'typeorm';

@Entity('TRNMATERIALREQD')
export class TRNMATERIALREQD {
    @PrimaryColumn({ type: 'bigint' })
    REQ_NO: string;

    @PrimaryColumn({ type: 'int' })
    SR_NO: number;

    @Column({ type: 'nvarchar', length: 200 })
    MATERIAL_NAME: string;

    @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
    QTY: number;

    @Column({ type: 'nvarchar', length: 10, nullable: true })
    UNIT: string;

    @Column({ type: 'varchar', length: 8, nullable: true })
    REQUIRED_DATE: string;

    @Column({ type: 'nvarchar', length: 500, nullable: true })
    PURPOSE: string;

    @Column({ type: 'int', default: 21 })
    STATUS_CODE: number;
}

